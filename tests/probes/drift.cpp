// SPDX-License-Identifier: AGPL-3.0-only
#include "../../crates/audio-windows/src/drift.hpp"
#include <cassert>
#include <cstdio>

int main(){
  AurDrift queue(48000);
  float stereo[960]{},outputs[960]{};
  for(int n=0;n<480;n++){stereo[2*n]=0.1f;stereo[2*n+1]=-0.2f;}
  assert(queue.push(stereo,480));
  assert(queue.pull(outputs,480)&&outputs[0]==0);
  assert(queue.push(stereo,480));
  for(int i=0;i<12000;i++){
    assert(queue.push(stereo, i%50?480:479));
    assert(queue.pull(outputs,480));
    for(int j=0;j<480;j++)assert(outputs[j*2]==0.1f&&outputs[j*2+1]==-0.2f);
  }
  queue.clear();
  assert(queue.pull(outputs,480)&&outputs[0]==0);
  assert(!queue.push(stereo,40000));
  assert(!queue.pull(nullptr,900));
  for(int i=0;i<4;i++)assert(queue.push(stereo,480));
  bool failed=false;
  for(int i=0;i<6;i++)failed|=!queue.pull(outputs,480);
  assert(failed);
  assert(queue.pull(outputs,480)&&outputs[0]==0);
  puts("Bounded WASAPI clock adapter passed on generated samples");
}
