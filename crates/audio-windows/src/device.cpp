// SPDX-License-Identifier: AGPL-3.0-only
// Windows SDK, MSVC. A selected application must already be isolated on a
// dedicated virtual endpoint. Never change Windows default devices or volumes.
#define NOMINMAX
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <audioclientactivationparams.h>
#include <audiopolicy.h>
#include <avrt.h>
#include <functiondiscoverykeys_devpkey.h>
#include <ks.h>
#include <ksmedia.h>
#include <propvarutil.h>
#include <wrl.h>
#include <atomic>
#include <string>
#include <memory>
#include <cstring>
#include <cwctype>
#include "aurisail.h"
#include "drift.hpp"

namespace {
using namespace Microsoft::WRL;
struct Apartment {
    HRESULT result = CoInitializeEx(nullptr,COINIT_MULTITHREADED);
    ~Apartment(){if(SUCCEEDED(result))CoUninitialize();}
};
struct Handle {
    HANDLE value;
    explicit Handle(HANDLE value=nullptr):value(value){}
    ~Handle(){if(value && value!=INVALID_HANDLE_VALUE) CloseHandle(value);}
    Handle(const Handle&)=delete;
    Handle &operator=(const Handle&)=delete;
};
struct Event:Handle{
    Event():Handle(CreateEventW(nullptr,FALSE,FALSE,nullptr)){}
};
struct Prop{
    PROPVARIANT value{};
    ~Prop(){PropVariantClear(&value);}
};
struct CoFree {void operator()(void *p)const{CoTaskMemFree(p);}};
std::string utf(const std::wstring &s){
    if(s.empty()||s.size()>4096)return {};
    int count=WideCharToMultiByte(CP_UTF8,WC_ERR_INVALID_CHARS,s.data(),static_cast<int>(s.size()),nullptr,0,nullptr,nullptr);
    if(!count)return {};
    std::string result(count,' ');
    if(!WideCharToMultiByte(CP_UTF8,WC_ERR_INVALID_CHARS,s.data(),static_cast<int>(s.size()),result.data(),count,nullptr,nullptr))return {};
    return result;
}
std::wstring identity(IMMDevice *d){
    wchar_t *s=nullptr;
    if(FAILED(d->GetId(&s))||!s)return {};
    std::unique_ptr<wchar_t,CoFree> hold(s);
    return s;
}
std::wstring property(IMMDevice *d,REFPROPERTYKEY key){
    ComPtr<IPropertyStore> store;Prop p;
    if(FAILED(d->OpenPropertyStore(STGM_READ,&store))||FAILED(store->GetValue(key,&p.value))||
       p.value.vt!=VT_LPWSTR||!p.value.pwszVal)return {};
    return p.value.pwszVal;
}
bool isCable(IMMDevice *d){
    // Avoid arbitrary physical speakers and "Stereo Mix" microphone devices.
    std::wstring name=property(d,PKEY_DeviceInterface_FriendlyName)+L" "+property(d,PKEY_Device_FriendlyName);
    std::transform(name.begin(),name.end(),name.begin(),[](wchar_t c){return static_cast<wchar_t>(std::towlower(c));});
    return name.find(L"vb-audio virtual cable")!=std::wstring::npos ||
           name.find(L"vb-audio cable")!=std::wstring::npos ||
           name.find(L"virtual audio cable")!=std::wstring::npos;
}
bool isolated(IMMDeviceEnumerator *devices,const std::wstring &id){
    for(auto role:{eConsole,eMultimedia,eCommunications}){
        ComPtr<IMMDevice> current;
        if(FAILED(devices->GetDefaultAudioEndpoint(eRender,role,&current)))return false;
        auto other=identity(current.Get());
        if(other.empty()||other==id)return false;
    }
    return true;
}
bool mix(IMMDevice *d,ComPtr<IAudioClient>&client,std::unique_ptr<WAVEFORMATEX,CoFree>&format){
    if(FAILED(d->Activate(__uuidof(IAudioClient),CLSCTX_ALL,nullptr,&client)))return false;
    WAVEFORMATEX *raw=nullptr;
    if(FAILED(client->GetMixFormat(&raw))||!raw)return false;
    format.reset(raw);
    if(raw->nChannels!=2||raw->nSamplesPerSec<8000||raw->nSamplesPerSec>192000||
        raw->wBitsPerSample!=32||raw->nBlockAlign!=8)return false;
    if(raw->wFormatTag==WAVE_FORMAT_IEEE_FLOAT)return true;
    return raw->wFormatTag==WAVE_FORMAT_EXTENSIBLE && raw->cbSize>=22 &&
        IsEqualGUID(reinterpret_cast<WAVEFORMATEXTENSIBLE*>(raw)->SubFormat,KSDATAFORMAT_SUBTYPE_IEEE_FLOAT);
}
struct Candidate{
    std::wstring input,output;
    DWORD pid=0;
    uint32_t rate=0;
};
bool sessions(IMMDevice *d,DWORD &pid){
    ComPtr<IAudioSessionManager2> manager;
    if(FAILED(d->Activate(__uuidof(IAudioSessionManager2),CLSCTX_ALL,nullptr,&manager)))return false;
    ComPtr<IAudioSessionEnumerator> items;int n=0;
    if(FAILED(manager->GetSessionEnumerator(&items))||FAILED(items->GetCount(&n))||n>2048)return false;
    for(int i=0;i<n;i++){
        ComPtr<IAudioSessionControl> control;
        AudioSessionState state;
        if(FAILED(items->GetSession(i,&control))||FAILED(control->GetState(&state)))return false;
        if(state==AudioSessionStateExpired)continue;
        ComPtr<IAudioSessionControl2> session;DWORD found=0;
        if(FAILED(control.As(&session)) || session->GetProcessId(&found)!=S_OK || !found){
            if(state==AudioSessionStateActive)return false;
            continue;
        }
        if(found==GetCurrentProcessId()||state!=AudioSessionStateActive)continue;
        if(pid&&pid!=found)return false;
        pid=found;
    }
    return true;
}
std::string sessionKey(const std::wstring&device,DWORD pid){
    return "cable:"+std::to_string(pid)+":"+utf(device);
}
int32_t inventory(void *ctx,aur_visit visit,Candidate *chosen,const char *in,const char *out){
    ComPtr<IMMDeviceEnumerator> devices;
    if(FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator),nullptr,CLSCTX_ALL,IID_PPV_ARGS(&devices))))return AUR_DRIVER;
    ComPtr<IMMDeviceCollection> collection;
    if(FAILED(devices->EnumAudioEndpoints(eRender,DEVICE_STATE_ACTIVE,&collection)))return AUR_DRIVER;
    UINT count=0;if(FAILED(collection->GetCount(&count))||count>256)return AUR_DRIVER;
    for(UINT i=0;i<count;i++){
        ComPtr<IMMDevice> d;if(FAILED(collection->Item(i,&d)))continue;
        auto id=identity(d.Get());
        auto label=utf(property(d.Get(),PKEY_Device_FriendlyName));
        if(id.empty()||label.empty())continue;
        ComPtr<IAudioClient> client;std::unique_ptr<WAVEFORMATEX,CoFree> format;
        if(!mix(d.Get(),client,format))continue;
        auto rate=format->nSamplesPerSec;
        if(isCable(d.Get())){
            DWORD pid=0;
            if(!isolated(devices.Get(),id)||!sessions(d.Get(),pid)||!pid)continue;
            Handle process(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION|SYNCHRONIZE,FALSE,pid));
            if(!process.value)continue;
            std::array<wchar_t,1024> path{};DWORD len=static_cast<DWORD>(path.size());
            if(!QueryFullProcessImageNameW(process.value,0,path.data(),&len))continue;
            std::wstring full(path.data(),len);
            label=utf(full.substr(full.find_last_of(L"\\/")+1))+" ("+std::to_string(pid)+") · "+label;
            auto key=sessionKey(id,pid);
            if(visit)visit(ctx,AUR_CABLE,key.c_str(),label.c_str(),rate);
            if(chosen&&key==in&&chosen->rate==rate){chosen->input=id;chosen->pid=pid;}
        }else{
            auto key="out:"+utf(id);
            if(visit)visit(ctx,AUR_OUTPUT,key.c_str(),label.c_str(),rate);
            if(chosen&&key==out&&chosen->rate==rate)chosen->output=id;
        }
    }
    return AUR_OK;
}

// Scope loopback to one process tree even when another program starts on the cable.
// No fallback to a whole-output stream if per-process activation fails.
class Activation : public RuntimeClass<RuntimeClassFlags<ClassicCom>,
                                            IActivateAudioInterfaceCompletionHandler,FtmBase> {
public:
    Event ready;
    ComPtr<IAudioClient> client;
    AUDIOCLIENT_ACTIVATION_PARAMS request{};
    PROPVARIANT args{};
    STDMETHOD(ActivateCompleted)(IActivateAudioInterfaceAsyncOperation *op) override {
        ComPtr<IUnknown> instance;
        HRESULT status=E_FAIL;
        if(SUCCEEDED(op->GetActivateResult(&status,&instance))&&SUCCEEDED(status)&&instance)
            instance.As(&client);
        SetEvent(ready.value);
        return S_OK;
    }
};
struct Session{
    Candidate route;
    Handle process,thread;
    Event cancel,opened,input,output;
    std::atomic<int32_t> fault{AUR_OK};
    std::atomic<bool> running{false};
    aur_process effect=nullptr;void *owner=nullptr;
    std::array<float,2*AUR_LIMIT> scratch{};

    int32_t receive(IAudioCaptureClient *read,AurDrift&buffer,bool&gap){
        UINT32 frames=0;BYTE *data=nullptr;DWORD flags=0;
        for(int i=0;i<32;i++){
            HRESULT hr=read->GetBuffer(&data,&frames,&flags,nullptr,nullptr);
            if(hr==AUDCLNT_S_BUFFER_EMPTY)return AUR_OK;
            if(FAILED(hr))return AUR_LOST;
            if(!frames||frames>AUR_LIMIT||(!data&&!(flags&AUDCLNT_BUFFERFLAGS_SILENT))){
                read->ReleaseBuffer(frames);return AUR_FORMAT;
            }
            if(flags&AUDCLNT_BUFFERFLAGS_DATA_DISCONTINUITY){buffer.clear();gap=true;}
            if(flags&AUDCLNT_BUFFERFLAGS_SILENT)std::fill_n(scratch.data(),2*frames,0.0f);
            else memcpy(scratch.data(),data,frames*2*sizeof(float));
            if(FAILED(read->ReleaseBuffer(frames)))return AUR_LOST;
            if(effect(owner,scratch.data(),frames,gap?AUR_GAP:0))return AUR_CALLBACK;
            gap=!buffer.push(scratch.data(),frames);
            std::fill_n(scratch.data(),2*frames,0.0f);
        }
        return AUR_OK;
    }
    int32_t play(IAudioClient *device,IAudioRenderClient *write,UINT32 capacity,AurDrift&buffer,bool&gap){
        UINT32 filled=0;
        if(FAILED(device->GetCurrentPadding(&filled))||filled>capacity)return AUR_LOST;
        UINT32 frames=capacity-filled;
        if(!frames)return AUR_OK;
        BYTE *data=nullptr;
        if(FAILED(write->GetBuffer(frames,&data))||!data)return AUR_LOST;
        if(!buffer.pull(reinterpret_cast<float*>(data),frames))gap=true;
        return FAILED(write->ReleaseBuffer(frames,0))?AUR_LOST:AUR_OK;
    }
    int32_t pump(){
        Apartment apartment;if(FAILED(apartment.result))return AUR_DRIVER;
        ComPtr<IMMDeviceEnumerator> devices;
        if(FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator),nullptr,CLSCTX_ALL,IID_PPV_ARGS(&devices))))return AUR_DRIVER;
        ComPtr<IMMDevice> speakers;
        if(FAILED(devices->GetDevice(route.output.c_str(),&speakers)))return AUR_TARGET;
        ComPtr<IAudioClient> destination;
        std::unique_ptr<WAVEFORMATEX,CoFree> format;
        if(!mix(speakers.Get(),destination,format)||format->nSamplesPerSec!=route.rate)return AUR_FORMAT;
        ComPtr<Activation> activation=Make<Activation>();
        if(!activation||!activation->ready.value)return AUR_DRIVER;
        auto& request=activation->request;
        request.ActivationType=AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK;
        request.ProcessLoopbackParams.TargetProcessId=route.pid;
        request.ProcessLoopbackParams.ProcessLoopbackMode=PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE;
        activation->args.vt=VT_BLOB;
        activation->args.blob.cbSize=sizeof(request);
        activation->args.blob.pBlobData=reinterpret_cast<BYTE*>(&request);
        ComPtr<IActivateAudioInterfaceAsyncOperation> operation;
        if(FAILED(ActivateAudioInterfaceAsync(VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK,__uuidof(IAudioClient),
            &activation->args,activation.Get(),&operation)))return AUR_PLATFORM;
        const HANDLE startup[]={cancel.value,activation->ready.value};
        if(WaitForMultipleObjects(2,startup,FALSE,4600)!=WAIT_OBJECT_0+1)return AUR_TIMEOUT;
        ComPtr<IAudioClient> source=activation->client;
        if(!source)return AUR_ACCESS;
        WAVEFORMATEX spec{};
        spec.wFormatTag=WAVE_FORMAT_IEEE_FLOAT;
        spec.nChannels=2;spec.nSamplesPerSec=route.rate;spec.nAvgBytesPerSec=route.rate*8;
        spec.nBlockAlign=8;spec.wBitsPerSample=32;
        constexpr DWORD eventMode=AUDCLNT_STREAMFLAGS_EVENTCALLBACK;
        if(FAILED(source->Initialize(AUDCLNT_SHAREMODE_SHARED,eventMode|AUDCLNT_STREAMFLAGS_LOOPBACK,0,0,&spec,nullptr))||
           FAILED(destination->Initialize(AUDCLNT_SHAREMODE_SHARED,eventMode,0,0,format.get(),nullptr)))return AUR_FORMAT;
        UINT32 capacity=0;
        if(FAILED(destination->GetBufferSize(&capacity))||!capacity||capacity>AUR_LIMIT)return AUR_FORMAT;
        ComPtr<IAudioCaptureClient> read;
        ComPtr<IAudioRenderClient> write;
        if(FAILED(source->SetEventHandle(input.value))||FAILED(destination->SetEventHandle(output.value))||
           FAILED(source->GetService(IID_PPV_ARGS(&read)))||FAILED(destination->GetService(IID_PPV_ARGS(&write))))return AUR_DRIVER;
        auto buffer=std::make_unique<AurDrift>(route.rate);
        bool gap=false;
        if(play(destination.Get(),write.Get(),capacity,*buffer,gap)!=AUR_OK)return AUR_DRIVER;
        if(FAILED(source->Start()))return AUR_ACCESS;
        if(FAILED(destination->Start())){source->Stop();return AUR_DRIVER;}
        DWORD task=0;
        HANDLE priority=AvSetMmThreadCharacteristicsW(L"Pro Audio",&task);
        running.store(true);
        SetEvent(opened.value);
        const HANDLE events[]={cancel.value,process.value,input.value,output.value};
        int32_t result=AUR_OK;
        while(result==AUR_OK){
            DWORD wait=WaitForMultipleObjects(4,events,FALSE,1500);
            if(wait==WAIT_OBJECT_0)break;
            if(wait==WAIT_OBJECT_0+2)result=receive(read.Get(),*buffer,gap);
            else if(wait==WAIT_OBJECT_0+3)result=play(destination.Get(),write.Get(),capacity,*buffer,gap);
            else result=wait==WAIT_TIMEOUT?AUR_TIMEOUT:AUR_LOST;
        }
        if(priority)AvRevertMmThreadCharacteristics(priority);
        source->Stop();destination->Stop();
        return result;
    }
    static DWORD WINAPI run(void *owner){
        Session *s=static_cast<Session*>(owner);
        try{s->fault.store(s->pump());}catch(...){s->fault.store(AUR_DRIVER);}
        s->running.store(false);
        SetEvent(s->opened.value);
        return 0;
    }
};
} // namespace
extern "C" int32_t aur_list(void *ctx,aur_visit visit){
    Apartment apartment;if(FAILED(apartment.result))return AUR_DRIVER;
    try{return inventory(ctx,visit,nullptr,nullptr,nullptr);}catch(...){return AUR_DRIVER;}
}
extern "C" int32_t aur_start(const char *in,const char *out,uint32_t rate,
                              void *owner,aur_process effect,void **result){
    if(!result||!in||!out||!effect||!owner)return AUR_TARGET;
    *result=nullptr;
    Apartment apartment;if(FAILED(apartment.result))return AUR_DRIVER;
    try{
        auto s=std::make_unique<Session>();
        if(!s->cancel.value||!s->opened.value||!s->input.value||!s->output.value)return AUR_DRIVER;
        s->route.rate=rate;s->owner=owner;s->effect=effect;
        int32_t status=inventory(nullptr,nullptr,&s->route,in,out);
        if(status!=AUR_OK)return status;
        if(s->route.input.empty()||s->route.output.empty()||!s->route.pid||s->route.input==s->route.output)return AUR_TARGET;
        s->process.value=OpenProcess(SYNCHRONIZE|PROCESS_QUERY_LIMITED_INFORMATION,FALSE,s->route.pid);
        if(!s->process.value)return AUR_ACCESS;
        s->thread.value=CreateThread(nullptr,0,Session::run,s.get(),0,nullptr);
        if(!s->thread.value)return AUR_DRIVER;
        Session *active=s.release();
        *result=active;
        if(WaitForSingleObject(active->opened.value,6500)!=WAIT_OBJECT_0)return AUR_TIMEOUT;
        if(!active->running.load())return active->fault.load()?active->fault.load():AUR_DRIVER;
        return AUR_OK;
    }catch(...){return AUR_DRIVER;}
}

extern "C" int32_t aur_status(void *handle){
    auto s=static_cast<Session*>(handle);
    if(!s)return AUR_LOST;
    if(s->fault.load())return s->fault.load();
    if(!s->running.load()||WaitForSingleObject(s->process.value,0)!=WAIT_TIMEOUT)return AUR_LOST;
    Apartment apartment;if(FAILED(apartment.result))return AUR_DRIVER;
    try{
        ComPtr<IMMDeviceEnumerator> devices;
        if(FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator),nullptr,CLSCTX_ALL,IID_PPV_ARGS(&devices))))return AUR_DRIVER;
        ComPtr<IMMDevice> cable;DWORD pid=0;
        if(!isolated(devices.Get(),s->route.input)||
           FAILED(devices->GetDevice(s->route.input.c_str(),&cable))||
           !isCable(cable.Get())||!sessions(cable.Get(),pid)||pid!=s->route.pid)return AUR_LOST;
        return AUR_OK;
    } catch(...){return AUR_DRIVER;}
}
extern "C" int32_t aur_stop(void *handle){
    auto s=static_cast<Session*>(handle);
    if(!s)return AUR_OK;
    SetEvent(s->cancel.value);
    if(WaitForSingleObject(s->thread.value,2500)!=WAIT_OBJECT_0)return AUR_TIMEOUT;
    delete s;
    return AUR_OK;
}
