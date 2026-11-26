function renderLoop({album,side}){
 const sr=44100,duration=16*60/(side?88:80),len=Math.ceil(sr*duration),L=new Float32Array(len),R=new Float32Array(len),beat=60/(side?88:80);
 let seed=42+album*29+side*13;
 const random=()=>{seed=(seed*16807)%2147483647;return (seed/2147483647)*2-1;};
 function note(time,freq,length,amp,pan=0){
  const start=Math.floor(time*sr), count=Math.floor(length*sr);
  for(let j=0;j<count;j++){const t=j/sr,env=(1-Math.exp(-t*80))*Math.exp(-t*3/length), v=(Math.sin(2*Math.PI*freq*t)+.28*Math.sin(2*Math.PI*freq*2*t)*Math.exp(-t*3)+.12*Math.sin(2*Math.PI*freq*3*t))*env*amp, i=(start+j)%len;L[i]+=v*(.7-pan*.25);R[i]+=v*(.7+pan*.25);}
 }
 const transpose=[0,3,-2,5][album]+side*5, semitone=n=>440*Math.pow(2,(n+transpose-69)/12);
 const chords=[[48,55,58,62,65],[53,60,64,67,69],[46,53,57,60,64],[51,58,62,65,69]];
 for(let bar=0;bar<4;bar++){
  const chord=chords[(bar+side)%4];
  chord.forEach((n,i)=>note(bar*4*beat+i*.009,semitone(n),beat*3.8,.038,(i-2)/3));
  for(let k=0;k<4;k++)note((bar*4+k)*beat,semitone(chord[0]-12+(k===3?7:0)),beat*.7,.11,0);
  for(let k=0;k<8;k++){
   const start=Math.floor((bar*4+k*.5+(k%2?.045:0))*beat*sr);
   for(let j=0;j<sr*.075;j++){const v=random()*.023*Math.exp(-j/(sr*.012)),i=(start+j)%len;L[i]+=v*.5;R[i]+=v;}
  }
  for(let k=0;k<4;k++){
   const start=Math.floor((bar*4+k)*beat*sr);
   for(let j=0;j<sr*.22;j++){const t=j/sr, kick=Math.sin(2*Math.PI*(47*t+9*(1-Math.exp(-t*25))))*.19*Math.exp(-t*26),snare=k%2?random()*.055*Math.exp(-t*24):0,i=(start+j)%len;L[i]+=kick+snare;R[i]+=kick+snare;}
  }
  const melody=[72,74,77,79,77,74,70,67];
  for(let k=0;k<4;k++)note((bar*4+k*.75+.5)*beat,semitone(melody[(bar*2+k+album)%8]),beat*.65,.024,.45);
 }
 for(let i=0;i<len;i++){const n=random()*.0018;L[i]=Math.tanh(L[i]+n);R[i]=Math.tanh(R[i]+n);}
 return {left:L.buffer,right:R.buffer,length:len,sampleRate:sr};
}

self.onmessage=({data})=>{const result=renderLoop(data);self.postMessage({key:data.key,...result},[result.left,result.right]);};
