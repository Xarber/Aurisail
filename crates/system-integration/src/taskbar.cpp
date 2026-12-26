// SPDX-License-Identifier: AGPL-3.0-only
// Only the primary, process-owned HWND is eligible. All taskbar operations
// run on its UI thread. The window can create a thumbnail toolbar only once.
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <commctrl.h>
#include <shobjidl.h>
#include <cstdint>
#include <cstdlib>
#include <cwchar>
extern "C" void aur_transport(uint32_t,uint32_t,uint32_t);
namespace {
constexpr UINT_PTR kOwner=0x41555343;
constexpr UINT kFirst=0x4221;
static HWND owner=nullptr;
static ITaskbarList3 *bar=nullptr;
static UINT ready=0;
static uint32_t epoch=0,flags=0;
static bool added=false;
static HANDLE display=INVALID_HANDLE_VALUE;

HICON glyph(unsigned index,bool playing) {
    BITMAPINFO info{};
    auto &header=info.bmiHeader;
    header.biSize=sizeof(header); header.biWidth=32;header.biHeight=-32;
    header.biPlanes=1;header.biBitCount=32;header.biCompression=BI_RGB;
    void *base=nullptr;
    auto image=CreateDIBSection(nullptr,&info,DIB_RGB_COLORS,&base,nullptr,0);
    if(!image||!base){if(image)DeleteObject(image);return nullptr;}
    auto pixels=static_cast<uint32_t *>(base);
    for(int y=0;y<32;y++) for(int x=0;x<32;x++){
        int dx=index==0?31-x:x;
        int height=std::abs(2*y-31);
        bool draw=height<=19 && dx>=9 && dx<=24 && height<=(25-dx)*5/4;
        if(index==1 && playing)draw=height<=19 && ((x>=8&&x<14)||(x>=18&&x<24));
        else if(index!=1)draw=height<=19 && ((dx>=6&&dx<=20&&height<=(21-dx)*5/4)||(dx>=22&&dx<=25));
        pixels[y*32+x]=draw?0xff15201fu:((x-16)*(x-16)+(y-16)*(y-16)<240?0xffa5f0dcu:0);
    }
    unsigned char mask[128]={};
    auto mono=CreateBitmap(32,32,1,1,mask);
    ICONINFO i{};i.fIcon=TRUE;i.hbmColor=image;i.hbmMask=mono;
    HICON icon=mono?CreateIconIndirect(&i):nullptr;
    DeleteObject(image);if(mono)DeleteObject(mono);return icon;
}
bool paint() {
    if(!owner||!bar||(!added&&!epoch))return false;
    bool playing=(flags&1)!=0;
    THUMBBUTTON buttons[3]{};
    const wchar_t* labels[]={L"Previous",playing?L"Pause":L"Play",L"Next"};
    const uint32_t bits[]={4,2,8};
    for(unsigned k=0;k<3;k++){
        auto &b=buttons[k];b.iId=kFirst+k;
        b.dwMask=static_cast<THUMBBUTTONMASK>(THB_ICON|THB_TOOLTIP|THB_FLAGS);
        b.dwFlags=!epoch?THBF_HIDDEN:(flags&bits[k])?THBF_ENABLED:THBF_DISABLED;
        b.hIcon=glyph(k,playing);
        wcscpy_s(b.szTip,labels[k]);
    }
    HRESULT status=added?bar->ThumbBarUpdateButtons(owner,3,buttons):bar->ThumbBarAddButtons(owner,3,buttons);
    for(auto &b:buttons)if(b.hIcon)DestroyIcon(b.hIcon);
    if(SUCCEEDED(status))added=true;
    return SUCCEEDED(status);
}
LRESULT CALLBACK taskbar(HWND hwnd,UINT msg,WPARAM wp,LPARAM lp,UINT_PTR id,DWORD_PTR){
    if(msg==WM_NCDESTROY){
        RemoveWindowSubclass(hwnd,taskbar,id);
        epoch=0;added=false;owner=nullptr;
        if(bar){bar->Release();bar=nullptr;}
    } else if(msg==ready && ready){
        added=false;
        if(epoch)paint();
    } else if(epoch && msg==WM_COMMAND && HIWORD(wp)==THBN_CLICKED){
        const UINT which=LOWORD(wp);
        if(kFirst<=which&&which<kFirst+3){
            constexpr uint32_t actions[]={4,3,5};
            aur_transport(epoch,actions[which-kFirst],0);return 0;
        }
    }
    return DefSubclassProc(hwnd,msg,wp,lp);
}
} // namespace
extern "C" int32_t aur_media(intptr_t window,uint32_t serial,const char*,const char*,const char*,
                             uint32_t,uint32_t,double,uint32_t controls) {
    auto hwnd=reinterpret_cast<HWND>(window);
    DWORD pid=0;
    if(!hwnd||!serial||GetWindowThreadProcessId(hwnd,&pid)!=GetCurrentThreadId()||
        pid!=GetCurrentProcessId()||(owner&&owner!=hwnd))return 1;
    if(!owner){
        ready=RegisterWindowMessageW(L"TaskbarButtonCreated");
        if(!ready||FAILED(CoCreateInstance(CLSID_TaskbarList,nullptr,CLSCTX_INPROC_SERVER,IID_PPV_ARGS(&bar))))return 1;
        if(FAILED(bar->HrInit())||!SetWindowSubclass(hwnd,taskbar,kOwner,0)){
            bar->Release();bar=nullptr;return 1;
        }
        owner=hwnd;
    }
    bool changed=flags!=controls || !epoch || !added;
    epoch=serial;flags=controls;
    return changed&&!paint()?1:0;
}
extern "C" void aur_withdraw(){
    epoch=0;
    if(owner&&added)paint();
    // The disabled owner remains to handle later opt-ins or shell restarts.
    // WM_NCDESTROY removes it before the HWND can be reused.
}
extern "C" int32_t aur_wake(int32_t on){
    if(on && display==INVALID_HANDLE_VALUE){
        REASON_CONTEXT why{};
        wchar_t label[]=L"Aurisail lyrics display";
        why.Version=POWER_REQUEST_CONTEXT_VERSION;
        why.Flags=POWER_REQUEST_CONTEXT_SIMPLE_STRING;
        why.Reason.SimpleReasonString=label;
        display=PowerCreateRequest(&why);
        if(display==INVALID_HANDLE_VALUE)return 1;
        if(!PowerSetRequest(display,PowerRequestDisplayRequired)){
            CloseHandle(display);display=INVALID_HANDLE_VALUE;return 1;
        }
    }
    if(!on&&display!=INVALID_HANDLE_VALUE){
        const auto ok=PowerClearRequest(display,PowerRequestDisplayRequired);
        CloseHandle(display);display=INVALID_HANDLE_VALUE;
        return ok?0:1;
    }
    return 0;
}
