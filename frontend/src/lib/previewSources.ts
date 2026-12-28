// Browser frame sources for the shared compositor: one hidden <video> per
// visible item (main clips + media layers), kept in sync with the timeline
// clock, plus decoded <img> elements for photos.

import { activeSources, type CompositorEnv, type Scene } from '../../../shared/compositor.ts';
import { isCanvasCaption, toRenderCaption } from './premium';
import { useSettings } from '../store/settingsStore';
import { useEditor } from '../store/editorStore';
import type { Project } from '../types';

/** Project → compositor scene (premium captions only; simple ones stay in the DOM overlay). */
export function buildScene(p: Project, editingId?: string | null, pickKey?: string | null): Scene {
  const layers = p.layers ?? [];
  return {
    background: p.background || '#000000',
    media: p.media.map((m) => ({ id: m.id, kind: m.kind, width: m.width, height: m.height })),
    videoTrack: p.videoTrack.map((c) => ({ id: c.id, mediaId: c.mediaId, trackStart: c.trackStart, in: c.in, out: c.out, speed: c.speed, effects: c.effects, transitionIn: c.transitionIn, frame: c.frame, frames: c.frames })),
    // While picking a key colour, show that overlay un-keyed so the screen colour can be clicked.
    layers: pickKey ? layers.map((l) => (l.id === pickKey && l.kind === 'media' && l.chroma ? { ...l, chroma: { ...l.chroma, on: false } } : l)) : layers,
    tracks: p.layerTracks ?? [],
    captions: p.captions.filter((c) => isCanvasCaption(c) && c.id !== editingId).map((c) => toRenderCaption(c)!),
    hideVideo: !!p.tracks?.video?.hidden,
    hideCaptions: !!p.tracks?.captions?.hidden,
  };
}

export class SourcePool {
  private videos = new Map<string, HTMLVideoElement>();
  private images = new Map<string, HTMLImageElement>();
  private urls = new Map<string, { url: string; kind: string }>();

  setMedia(p: Project, previewQuality: number) {
    this.urls.clear();
    for (const m of p.media) this.urls.set(m.id, { url: (previewQuality !== 0 && m.previewUrl) || m.url, kind: m.kind });
    const brand = useSettings.getState().brand;
    if (brand.logo && brand.logoUrl && !this.urls.has(brand.logo)) this.urls.set(brand.logo, { url: brand.logoUrl, kind: 'image' });
  }

  private image(mediaId: string): HTMLImageElement | null {
    let img = this.images.get(mediaId);
    if (!img) {
      const u = this.urls.get(mediaId);
      if (!u) return null;
      img = new Image();
      img.src = u.url;
      this.images.set(mediaId, img);
    }
    return img.complete && img.naturalWidth ? img : null;
  }

  /** Create / retire / sync video elements for time t. */
  sync(p: Project, scene: Scene, t: number, playing: boolean) {
    const need = activeSources(scene, t, 0.8);
    const keys = new Set(need.map((n) => n.key));
    for (const [k, el] of this.videos) {
      if (keys.has(k)) continue;
      el.pause();
      el.removeAttribute('src');
      el.load();
      this.videos.delete(k);
      this.held.delete(k);
    }
    const mainMuted = !!p.tracks?.video?.muted;
    for (const n of need) {
      const u = this.urls.get(n.mediaId);
      if (!u) continue;
      if (u.kind === 'image') {
        this.image(n.mediaId);
        continue;
      }
      let el = this.videos.get(n.key);
      if (!el) {
        el = document.createElement('video');
        el.preload = 'auto';
        el.playsInline = true;
        el.src = u.url;
        this.videos.set(n.key, el);
      }
      // Speed, volume and whether this item is on screen right now.
      let speed = 1;
      let volume = 0;
      let live = false;
      let loop = false;
      let frozen = false;
      if (n.key.startsWith('clip:')) {
        const c = p.videoTrack.find((x) => `clip:${x.id}` === n.key);
        if (c) {
          speed = c.speed || 1;
          volume = mainMuted ? 0 : (c.volume ?? 1);
          live = t >= c.trackStart && t < c.trackStart + (c.out - c.in) / speed;
        }
      } else {
        const l = (p.layers ?? []).find((x) => `layer:${x.id}` === n.key);
        if (l && l.kind === 'media') {
          speed = l.speed || 1;
          const tr = p.layerTracks?.find((x) => x.id === l.trackId);
          volume = tr?.muted || l.muted ? 0 : Math.min(1, l.volume);
          live = t >= l.start && t < l.end;
          loop = !!l.loop;
          frozen = l.freeze != null;
        }
      }
      speed *= useEditor.getState().playbackRate || 1; // preview speed (Tap to sync 0.75x)
      if (el.playbackRate !== speed) el.playbackRate = speed; // preservesPitch is on by default
      el.loop = loop;
      if (frozen) live = false; // a freeze frame is a still: seek, never play
      el.muted = volume <= 0 || !live;
      el.volume = Math.max(0, Math.min(1, volume));
      // A person cut-out is drawn over the main video, so it follows that video's own clock: any lag doubles the head.
      let target = n.srcTime;
      let maxDrift = 0.3;
      if (playing && live && p.layers?.some((x) => `layer:${x.id}` === n.key && x.kind === 'media' && x.front)) {
        const c = p.videoTrack.find((x) => t >= x.trackStart && t < x.trackStart + (x.out - x.in) / (x.speed || 1));
        const main = c && this.videos.get(`clip:${c.id}`);
        if (c && main && !main.paused && !main.seeking) {
          target += main.currentTime - (c.in + (t - c.trackStart) * (c.speed || 1));
          maxDrift = 0.12;
          const gap = target - el.currentTime;
          if (Math.abs(gap) > 0.015) el.playbackRate = speed * (1 + Math.max(-0.25, Math.min(0.25, gap * 4)));
        }
      }
      const diff = Math.abs(el.currentTime - (playing && live ? target : n.srcTime));
      if (playing && live) {
        if (el.paused) void el.play().catch(() => undefined);
        if (diff > maxDrift && !el.seeking) { this.hold(n.key, el); el.currentTime = target; }
      } else {
        if (!el.paused) el.pause();
        if (diff > 0.04 && !el.seeking && el.readyState >= 1) { this.hold(n.key, el); el.currentTime = n.srcTime; }
      }
    }
  }

  env(createCanvas: CompositorEnv['createCanvas']): CompositorEnv {
    return {
      createCanvas,
      frame: (key, mediaId) => {
        const u = this.urls.get(mediaId);
        if (u?.kind === 'image' || key.startsWith('img:')) return this.image(mediaId);
        const el = this.videos.get(key);
        if (!el) return null;
        if (el.readyState >= 2 && !el.seeking) { this.held.delete(key); return el; }
        return this.held.get(key) ?? (el.readyState >= 2 ? el : null); // seeking: keep showing the last picture, no black flash
      },
    };
  }

  /** The last shown picture of a video, kept while it jumps to another time so the preview does not blink. */
  private held = new Map<string, HTMLCanvasElement>();
  private hold(key: string, el: HTMLVideoElement) {
    if (this.held.has(key) || el.readyState < 2 || !el.videoWidth) return;
    const k = Math.min(1, 720 / Math.max(el.videoWidth, el.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(el.videoWidth * k));
    c.height = Math.max(1, Math.round(el.videoHeight * k));
    c.getContext('2d')?.drawImage(el, 0, 0, c.width, c.height);
    this.held.set(key, c);
  }

  /** The <video> currently showing the main clip (for the frosted-glass backdrop etc.). */
  stopAll() {
    for (const el of this.videos.values()) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    this.videos.clear();
    this.held.clear();
  }
}
