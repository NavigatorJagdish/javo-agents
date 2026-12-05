import {useEffect, useRef, useState} from 'react';
import captureModule from './voiceCapture.worklet.js?url&no-inline';
import {errorText} from './SpeechStudio';
import {transcribeConversation} from './ConversationAudio';

const MAX_TURN_SECONDS = 28;
const END_PAUSE_SECONDS = 0.85;
const PRE_ROLL_SECONDS = 0.32;

type Phase = 'connecting' | 'listening' | 'speaking' | 'transcribing';
interface Props {
  language: string;
  onSpeechStart: () => void;
  isPlaying: () => boolean;
  onTranscript: (text: string) => void;
  onError: (message: string) => void;
}

export function HandsFreeConversation(props: Props) {
  const current = useRef(props);
  current.current = props;
  const [phase, setPhase] = useState<Phase>('connecting');

  useEffect(() => {
    let active = true;
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    let capture: AudioWorkletNode | undefined;
    let source: MediaStreamAudioSourceNode | undefined;
    let request: {controller: AbortController; frames: Float32Array[]; samples: number} | undefined;
    let recent: Float32Array[] = [];
    let recentSamples = 0;
    let frames: Float32Array[] | undefined;
    let samples = 0;
    let voiced = 0;
    let silent = 0;
    let noise = 0.006;

    function release() {
      if (!active) return;
      active = false;
      request?.controller.abort();
      request = undefined;
      frames = undefined;
      recent = [];
      if (capture) {
        capture.port.onmessage = null;
        capture.port.close();
        capture.disconnect();
      }
      source?.disconnect();
      stream?.getTracks().forEach(track => {
        track.removeEventListener('ended', microphoneEnded);
        track.stop();
      });
      if (context && context.state !== 'closed') void context.close().catch(() => {});
    }

    function fail(message: string) {
      if (!active) return;
      release();
      current.current.onError(message);
    }

    function microphoneEnded() {
      fail('Microphone disconnected. Reconnect it and start voice chat again.');
    }

    async function finish(utterance: Float32Array[], length: number, rate: number) {
      const controller = new AbortController();
      request = {controller, frames: utterance, samples: length};
      setPhase('transcribing');
      try {
        const text = await transcribeConversation(utterance, rate, current.current.language, controller.signal);
        if (active && !controller.signal.aborted && text) current.current.onTranscript(text);
      } catch (error) {
        if (active && !controller.signal.aborted) fail(errorText(error));
      } finally {
        if (active && request?.controller === controller) {
          request = undefined;
          setPhase('listening');
        }
      }
    }

    function receive(frame: Float32Array, rate: number) {
      if (!active) return;
      let energy = 0;
      for (const sample of frame) energy += sample * sample;
      const rms = Math.sqrt(energy / frame.length);
      const playing = current.current.isPlaying();
      const threshold = playing ? Math.max(0.032, noise * 4) : Math.max(0.014, noise * 2.7);
      const speaking = rms >= (frames ? threshold * 0.7 : threshold);

      if (!frames) {
        recent.push(frame);
        recentSamples += frame.length;
        while (recentSamples - recent[0].length >= rate * PRE_ROLL_SECONDS) {
          recentSamples -= recent[0].length;
          recent.shift();
        }
        if (!playing && !speaking) noise = noise * 0.98 + Math.min(rms, 0.025) * 0.02;
        voiced = speaking ? voiced + frame.length : 0;
        if (voiced < rate * (playing ? 0.16 : 0.12)) return;

        // A short pause followed by more speech during recognition stays one utterance.
        const previous = request;
        previous?.controller.abort();
        request = undefined;
        if (previous && previous.samples + recentSamples < rate * (MAX_TURN_SECONDS - 1)) {
          frames = [...previous.frames, ...recent];
          samples = previous.samples + recentSamples;
        } else {
          frames = recent;
          samples = recentSamples;
        }
        recent = [];
        recentSamples = 0;
        silent = 0;
        current.current.onSpeechStart();
        setPhase('speaking');
        return;
      }

      frames.push(frame);
      samples += frame.length;
      silent = speaking ? 0 : silent + frame.length;
      if (silent < rate * END_PAUSE_SECONDS && samples < rate * MAX_TURN_SECONDS) return;
      const utterance = frames;
      frames = undefined;
      voiced = 0;
      void finish(utterance, samples, rate);
    }

    async function start() {
      if (!active) return;
      try {
        const mic = await navigator.mediaDevices.getUserMedia({audio:{
          channelCount:1, echoCancellation:true, noiseSuppression:true, autoGainControl:true,
        },video:false});
        if (!active) {
          mic.getTracks().forEach(track => track.stop());
          return;
        }
        stream = mic;
        for (const track of stream.getAudioTracks()) track.addEventListener('ended', microphoneEnded);
        const audio = new AudioContext({sampleRate:16000});
        context = audio;
        await Promise.all([audio.resume(), audio.audioWorklet.addModule(captureModule)]);
        if (!active) return;
        source = audio.createMediaStreamSource(stream);
        capture = new AudioWorkletNode(audio, 'javo-voice-capture', {numberOfInputs:1, numberOfOutputs:0, channelCount:1, channelCountMode:'explicit'});
        capture.port.onmessage = event => receive(event.data, audio.sampleRate);
        capture.onprocessorerror = () => fail('Microphone processing stopped. Start voice chat again.');
        source.connect(capture);
        setPhase('listening');
      } catch {
        fail('Microphone could not start. Check permission and that an input device is connected.');
      }
    }

    // Wait until any React development-mode effect replay has been cleaned up.
    queueMicrotask(() => void start());
    return release;
  }, []);

  return <p role="status" className="text-sm">{{
    connecting:'Connecting to your microphone…',
    listening:'Listening. You can speak at any time.',
    speaking:'Hearing you…',
    transcribing:'Transcribing on this PC…',
  }[phase]}</p>;
}
