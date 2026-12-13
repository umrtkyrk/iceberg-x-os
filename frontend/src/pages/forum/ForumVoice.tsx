import { useEffect, useRef, useState } from 'react';
import { api } from '../../utils/api';

const MAX_BYTES = 10 * 1024 * 1024;
export const isVoiceFile = (name: string) => /^voice-.*\.(webm|ogg|m4a)$/i.test(name);
export function VoicePlayback({ path, name }: { path: string; name: string }) {
  const player = useRef<HTMLAudioElement>(null);
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let disposed = false;
    let objectUrl = '';
    setFailed(false);
    setUrl('');
    const load = async () => {
      try {
        const { blob } = await api.downloadBlob(path);
        if (disposed) return;
        const mime = /\.m4a$/i.test(name) ? 'audio/mp4' : /\.ogg$/i.test(name) ? 'audio/ogg' : 'audio/webm';
        objectUrl = URL.createObjectURL(blob.slice(0, blob.size, mime));
        setUrl(objectUrl);
      } catch {
        if (!disposed) setFailed(true);
      }
    };

    // The file endpoint requires authentication. Fetch only recordings near the viewport.
    let observer: IntersectionObserver | undefined;
    if (player.current && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(entries => {
        if (!disposed && entries.some(entry => entry.isIntersecting)) {
          observer?.disconnect();
          void load();
        }
      }, { rootMargin: '150px' });
      observer.observe(player.current);
    } else {
      void load();
    }
    return () => {
      disposed = true;
      observer?.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path, name, attempt]);

  return <div className="talk-voice-player">
    <audio ref={player} controls controlsList="nodownload" preload="metadata" src={url || undefined}
      aria-label="Voice message" aria-busy={!url && !failed} onError={() => setFailed(true)}/>
    {failed && <button type="button" className="talk-pill" onClick={() => setAttempt(n => n + 1)}>
      Audio unavailable. Retry
    </button>}
  </div>;
}

export function VoiceRecorder({disabled, onRecorded, onActive}: {disabled: boolean; onRecorded: (file: File)=>Promise<void>; onActive: (active:boolean)=>void}) {
  const [recording,setRecording]=useState(false), [seconds,setSeconds]=useState(0), [error,setError]=useState(''), [requesting,setRequesting]=useState(false);
  const recorder=useRef<MediaRecorder|null>(null), stream=useRef<MediaStream|null>(null), discard=useRef(false), live=useRef(true), requestingRef=useRef(false);
  const release=()=>{stream.current?.getTracks().forEach(t=>t.stop()); stream.current=null;};
  useEffect(()=>{live.current=true;return()=>{live.current=false; onActive(false); discard.current=true; if(recorder.current?.state==='recording')recorder.current.stop(); release();};},[]);
  useEffect(()=>{if(!recording)return;const timer=window.setInterval(()=>setSeconds(n=>n+1),1000);return()=>window.clearInterval(timer);},[recording]);
  const start=async()=>{
    if(disabled||requestingRef.current)return;
    if(!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder==='undefined'){setError('Voice recording needs a supported browser and HTTPS (or localhost).');return;}
    requestingRef.current=true;setRequesting(true);setError('');discard.current=false;
    try {
      const input=await navigator.mediaDevices.getUserMedia({audio:true});
      if(!live.current){input.getTracks().forEach(t=>t.stop());return;} stream.current=input;
      const type=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
      const rec=new MediaRecorder(input,type?{mimeType:type}:undefined);recorder.current=rec;
      let bytes=0;const chunks:Blob[]=[];
      rec.ondataavailable=e=>{if(!e.data.size)return;bytes+=e.data.size;if(bytes>MAX_BYTES){discard.current=true;setError('Voice message exceeds 10 MB. Please record a shorter message.');if(rec.state==='recording')rec.stop();return;}chunks.push(e.data);};
      const timeout=window.setTimeout(()=>{if(rec.state==='recording')rec.stop();},120000);
      rec.onerror=()=>{discard.current=true;setError('Recording failed. Please try again.');if(rec.state==='recording')rec.stop();release();};
      rec.onstop=()=>{window.clearTimeout(timeout);release();if(!live.current)return;setRecording(false);onActive(false);
        if(!discard.current&&bytes){const mime=rec.mimeType||'audio/webm',ext=mime.includes('mp4')?'m4a':mime.includes('ogg')?'ogg':'webm';void onRecorded(new File(chunks,`voice-${Date.now()}.${ext}`,{type:mime})).catch(e=>{if(live.current)setError(e instanceof Error?e.message:'Voice upload failed.');});}
      };
      rec.start(250);setSeconds(0);setRecording(true);onActive(true);
    }catch(e){release();if(live.current)setError('Microphone unavailable or permission denied.');}
    finally{requestingRef.current=false;if(live.current)setRequesting(false);}
  };
  return <div className="talk-voice-recorder">{recording ? <><span role="status">● Recording {seconds}s / 120s</span><button type="button" className="talk-pill" onClick={()=>recorder.current?.stop()}>Stop & attach</button><button type="button" className="talk-pill" onClick={()=>{discard.current=true;recorder.current?.stop();}}>Discard</button></> : <button type="button" className="talk-pill" disabled={disabled||requesting} onClick={()=>void start()}>{requesting?'Waiting for microphone…':'🎙 Voice message'}</button>}{error&&<span role="alert">{error}</span>}</div>;
}
