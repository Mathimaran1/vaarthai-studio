// Core data model. Mirrored in backend/models.py (Pydantic).

import type { Preset } from '../../shared/premiumPresets.ts';
import type { Effect, Layer, Marker, Track, Transition } from '../../shared/layers.ts';
export type { Effect, Layer, Marker, Track, Transition };

export type Word = {
  text: string;
  start: number;
  end: number;
  /** Extension: keyword chosen by "auto-highlight keywords". */
  emphasis?: boolean;
};

export type Animation = 'none' | 'pop' | 'bounce' | 'fade' | 'typewriter';

export type CaptionStyle = {
  font: string;
  /** px on a frame whose short side is 1080 px (scaled for preview/export). */
  size: number;
  color: string;
  highlightColor: string;
  stroke: string;
  strokeWidth: number;
  bg?: string;
  align: 'left' | 'center' | 'right';
  lineSpacing: number;
  animation: Animation;
  wordHighlight: boolean;
  preset?: string;
  bold?: boolean; // default true
  italic?: boolean;
  keywordColor?: string; // defaults to highlightColor
  animOut?: AnimOut;
  animLoop?: AnimLoop;
  /** In / Out animation length in seconds (0.1–1.0, default 0.3). */
  animInDur?: number;
  animOutDur?: number;
  /** Drop shadow depth, same units as strokeWidth (0 = none). */
  shadow?: number;
  /** Soft glow halo around the text: radius in the same units as strokeWidth (0 / unset = none). */
  glow?: number;
  glowColor?: string;
  /** Premium canvas preset (shared/premiumPresets.ts). When set, the canvas renderer draws this caption. */
  premium?: Preset;
};

export type AnimOut = 'none' | 'fade' | 'pop' | 'slide';
export type AnimLoop = 'none' | 'pulse' | 'wiggle';

export type TrackFlags = { locked?: boolean; hidden?: boolean; muted?: boolean };
export type Tracks = { captions?: TrackFlags; video?: TrackFlags; music?: TrackFlags };

export type Caption = {
  id: string;
  text: string; // may contain "\n" for multi-line
  start: number; // seconds on the TIMELINE
  end: number;
  x: number; // 0–1, centre of caption relative to video frame
  y: number;
  maxWidth: number; // 0–1 of frame width, drives auto-wrap
  words?: Word[];
  script: 'tanglish' | 'tamil';
  style: CaptionStyle;
};

export type Clip = {
  id: string; mediaId: string; trackStart: number; in: number; out: number;
  /** Storytelling extras (main track only): speed 0.25–4, effects, transition from the previous clip. */
  speed?: number; effects?: Effect[]; transitionIn?: Transition;
};
export type AudioClip = Clip & { volume: number };

export type Ratio = '16:9' | '9:16' | '1:1';

export type MediaItem = {
  id: string;
  kind: 'video' | 'image' | 'audio';
  name: string;
  url: string;
  previewUrl?: string;
  duration: number;
  width?: number;
  height?: number;
  // Extras filled in by the backend (not required by the core model).
  thumbUrl?: string;
  peaksUrl?: string;
  hasAudio?: boolean;
  hasSpeech?: boolean | null;
  ready?: boolean;
  /** Has a transparency channel (PNG/WebP, WebM VP9 alpha, ProRes 4444, GIF). */
  alpha?: boolean;
  /** Animated GIF / WebP: plays as a looping video. */
  animated?: boolean;
};

export type Project = {
  id: string;
  name: string;
  ratio: Ratio;
  media: MediaItem[];
  videoTrack: Clip[];
  musicTrack: AudioClip[];
  captions: Caption[];
  updatedAt: string;
  background?: string; // canvas colour behind letterboxed video (export pad colour)
  tracks?: Tracks;
  /** Storytelling layers (overlays, text templates, adjustment, sound effects). */
  layers?: Layer[];
  /** Extra tracks, in display order top → bottom (text tracks, overlays N..1, sound effects). */
  layerTracks?: Track[];
  /** B-roll suggestion markers on the ruler. */
  markers?: Marker[];
};

export type ProjectMeta = {
  id: string;
  name: string;
  ratio: Ratio;
  duration: number;
  captionCount: number;
  thumbUrl?: string;
  updatedAt: string;
  createdAt: string;
};

export type SpellingStyle = {
  zh: 'zh' | 'l';
  longVowel: 'double' | 'single';
  cha: 'ch' | 's';
  verb: 'panren' | 'pannuren';
};

export type WordListEntry = { hears: string; write: string };

export type Selection =
  | { kind: 'caption'; id: string }
  | { kind: 'video'; id: string }
  | { kind: 'music'; id: string }
  | { kind: 'layer'; id: string }
  | { kind: 'transition'; id: string } // id = the clip the transition leads into
  | null;

export type Job<T = unknown> = {
  id: string;
  status: 'queued' | 'running' | 'done' | 'error' | 'cancelled';
  progress: number;
  step: string;
  result: T | null;
  error: { code: string; message: string; [k: string]: unknown } | null;
  warnings: string[];
  eta: number | null;
  /** Streamed preview data while running (e.g. captions found so far). */
  partial?: { captions?: Caption[] } | null;
};
