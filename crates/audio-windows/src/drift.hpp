// SPDX-License-Identifier: AGPL-3.0-only
#pragma once
#include <algorithm>
#include <array>
#include <cstddef>
#include <cmath>

// Bounded crossing between two independent endpoint clocks on the same thread.
// Feedback is limited to ±0.15%. Large discontinuities discard old samples.
class AurDrift {
  static constexpr size_t capacity = 32768;
  std::array<std::array<float, 2>, capacity> ring{};
  size_t head = 0, size = 0, target;
  double phase = 0, speed = 1;
  bool primed = false;
public:
  explicit AurDrift(size_t rate): target(std::clamp<size_t>(rate / 40, 256, 4800)) {}
  void clear() {
    size = 0; head = 0; phase = 0; speed = 1; primed = false;
  }
  bool push(const float *data, size_t frames) {
    if (!data || frames > capacity || frames + size > capacity) {clear();return false;}
    for(size_t i=0;i<frames;i++)ring[(head+size+i)%capacity]={data[2*i],data[2*i+1]};
    size += frames;
    return true;
  }
  bool pull(float *data,size_t frames){
    if (!data || frames > capacity) return false;
    std::fill_n(data,2*frames,0.0f);
    if(!primed){
      if(size < std::max(target, frames+2)) return true;
      primed=true;
    }
    const double ratio = static_cast<double>(size)/static_cast<double>(target);
    speed += 0.02*(1.0+std::clamp((ratio-1.0)*0.004,-0.0015,0.0015)-speed);
    for(size_t i=0;i<frames;i++){
      if(size<2){clear();return false;}
      const auto &a=ring[head],&b=ring[(head+1)%capacity];
      for(int c=0;c<2;c++)data[2*i+c]=a[c]+static_cast<float>(phase)*(b[c]-a[c]);
      phase+=speed;
      const auto used=static_cast<size_t>(phase);
      phase-=static_cast<double>(used);
      size-=used;head=(head+used)%capacity;
    }
    return true;
  }
};
