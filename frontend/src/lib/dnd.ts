// Drag-and-drop payload types shared by the left panel and the timeline.
export const MEDIA_DND = 'application/x-vaarthai-media';
export const TEMPLATE_DND = 'application/x-vaarthai-template';
export const TRANSITION_DND = 'application/x-vaarthai-transition';
export const EFFECT_DND = 'application/x-vaarthai-effect';
export const SFX_DND = 'application/x-vaarthai-sfx';

/** dataTransfer.types is lower-cased by browsers. */
export const hasType = (e: React.DragEvent, t: string) => Array.from(e.dataTransfer.types).includes(t);
