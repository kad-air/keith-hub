"use client";

// The mic engine: one AudioContext, the capture worklet, the pitch worker.
// Created from a tap (iOS will not start audio otherwise). See
// docs/scale-hero.md, "Audio pipeline".

import type { AnalysisFrame, GateSettings } from "@/lib/scale-hero/frames";
import type { FromWorker, ToWorker } from "@/lib/scale-hero/protocol";
import type { TrackerEvent } from "@/lib/scale-hero/noteEvents";
import { setAudioSession } from "./clicks";

export type MicErrorKind = "denied" | "no-mic" | "busy" | "insecure" | "unsupported" | "other";

export class MicError extends Error {
  kind: MicErrorKind;
  constructor(kind: MicErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

type FrameListener = (frames: AnalysisFrame[]) => void;
type EventListener = (events: TrackerEvent[]) => void;

export class MicEngine {
  ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  private worker: Worker | null = null;
  private listeners = new Set<FrameListener>();
  private eventListeners = new Set<EventListener>();
  private gate: GateSettings;

  constructor(gate: GateSettings) {
    this.gate = gate;
  }

  /**
   * Listening right now: the context is running AND the mic stream and
   * worker are live. stop() leaves the context running (for reuse), so the
   * context alone is not enough: that is what made "Play again" start a run
   * with nothing listening.
   */
  get running(): boolean {
    return (
      this.ctx !== null &&
      this.ctx.state === "running" &&
      this.stream !== null &&
      this.stream.getTracks().some((t) => t.readyState === "live") &&
      this.worker !== null
    );
  }

  onFrames(fn: FrameListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Note events (onset times on the AudioContext clock, not latency-corrected). */
  onEvents(fn: EventListener): () => void {
    this.eventListeners.add(fn);
    return () => this.eventListeners.delete(fn);
  }

  setGate(gate: GateSettings): void {
    this.gate = gate;
    this.worker?.postMessage({ type: "gate", gate } satisfies ToWorker);
  }

  /**
   * MUST be called from a user gesture. Creates (or reuses) the context
   * synchronously before any await, which is what iOS needs.
   */
  async start(existing?: AudioContext): Promise<AudioContext> {
    if (typeof window === "undefined") throw new MicError("unsupported", "No window");
    if (!window.isSecureContext) {
      throw new MicError("insecure", "The microphone needs a secure (https) page.");
    }
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor || !navigator.mediaDevices?.getUserMedia) {
      throw new MicError("unsupported", "This browser can't record audio.");
    }
    // Before the context and the mic: tell iOS this page plays AND records,
    // so it keeps output on the loudspeaker rather than treating it as a call.
    setAudioSession("play-and-record");
    const ctx = existing ?? this.ctx ?? new Ctor({ latencyHint: "interactive" });
    this.ctx = ctx;
    const resumed = ctx.resume();
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
      });
    } catch (err) {
      const name = (err as { name?: string }).name ?? "";
      if (name === "NotAllowedError" || name === "SecurityError") {
        throw new MicError("denied", "Microphone access was blocked.");
      }
      if (name === "NotFoundError" || name === "OverconstrainedError") {
        throw new MicError("no-mic", "No microphone was found.");
      }
      if (name === "NotReadableError" || name === "AbortError") {
        throw new MicError("busy", "The microphone is in use by something else.");
      }
      throw new MicError("other", String(err));
    }
    await resumed;
    if (!ctx.audioWorklet) {
      this.stop();
      throw new MicError("unsupported", "This browser has no AudioWorklet.");
    }
    await ctx.audioWorklet.addModule("/scale-hero/capture-worklet.js");
    const source = ctx.createMediaStreamSource(this.stream);
    const node = new AudioWorkletNode(ctx, "sh-capture", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 1,
      channelCountMode: "explicit",
    });
    // Safari only runs a worklet that is pulled by the destination; a zero
    // gain keeps the mic out of the speakers.
    const mute = ctx.createGain();
    mute.gain.value = 0;
    source.connect(node);
    node.connect(mute);
    mute.connect(ctx.destination);
    this.node = node;

    const worker = new Worker(new URL("../../lib/scale-hero/pitch.worker.ts", import.meta.url));
    worker.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.type === "frames") {
        this.listeners.forEach((fn) => fn(m.frames));
        if (m.events.length) this.eventListeners.forEach((fn) => fn(m.events));
      }
      else if (m.type === "error") console.error("[scale-hero worker]", m.message);
    };
    const channel = new MessageChannel();
    worker.postMessage(
      { type: "init", sampleRate: ctx.sampleRate, port: channel.port2, gate: this.gate } satisfies ToWorker,
      [channel.port2],
    );
    node.port.postMessage({ type: "port", port: channel.port1 }, [channel.port1]);
    this.worker = worker;
    return ctx;
  }

  /** Stops the mic and worker. Leaves the AudioContext open for reuse. */
  stop(): void {
    const hadMic = this.stream !== null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.node?.disconnect();
    this.node = null;
    this.worker?.terminate();
    this.worker = null;
    // Mic off: back to plain playback so later clicks play at full volume.
    if (hadMic) setAudioSession("playback");
  }

  close(): void {
    this.stop();
    void this.ctx?.close();
    this.ctx = null;
  }
}

/** What to tell the person, in words, for each failure. */
export function micErrorHelp(kind: MicErrorKind): string[] {
  switch (kind) {
    case "denied":
      return [
        "Scale Hero needs the microphone to hear your guitar. Nothing is recorded or uploaded; the sound is analysed on the phone and thrown away.",
        "In Safari: tap the aA button in the address bar, then Website Settings, and set Microphone to Allow.",
        "From the Home Screen app, or if that doesn't show it: open the iPhone Settings app, go to Apps, Safari, Microphone, and choose Ask or Allow. Then come back and tap Start again.",
      ];
    case "no-mic":
      return ["No microphone was found. If an audio interface or headset is plugged in, check it, then try again."];
    case "busy":
      return ["Another app is using the microphone (a call, a voice memo, another tab). Close it and tap Start again."];
    case "insecure":
      return ["The microphone only works over https. Open the hub at its https address."];
    case "unsupported":
      return ["This browser can't do live audio analysis. Use Safari on iOS 15 or later, or a current Chrome or Firefox."];
    default:
      return ["The microphone couldn't start. Try again, and reload the page if it keeps failing."];
  }
}
