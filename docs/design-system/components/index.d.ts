// Islands of the One: DOM reference components. Each factory returns an HTMLElement.
// The game renders its UI in Phaser; these define the look the engine reproduces.
export type Tier = 1 | 2 | 3 | 4 | 5;
export type GlyphState = 'lit' | 'draining' | 'dark' | 'dead' | 'ink';
export type IconName = 'sparkglass' | 'hookblade' | 'ration' | 'tonic' | 'bomb' | 'lunge' | 'lock' | 'reticle';
export interface PanelProps { children?: Node | string | Array<Node | string>; title?: string; plain?: boolean; rim?: string; width?: number }
export interface ButtonProps { label: string; variant?: 'primary' | 'secondary'; disabled?: boolean; pressed?: boolean; focused?: boolean; onClick?: (e: MouseEvent) => void }
export interface TooltipProps { name: string; kind?: string; tier?: Tier; stats?: string[]; lore?: string[]; maker?: string }
export interface InventorySlotProps { icon?: IconName; tier?: Tier; count?: number; selected?: boolean }
export interface WritBarProps { name?: string; seed?: number; letters?: number; lines?: 1 | 2 | 3 | 4; charge?: number }
export interface InscriptionProps { text?: string; script?: 'old' | 'greek' | 'latin' | 'choir'; count?: number; seed?: number; state?: GlyphState | 'trace' | 'reveal'; resolved?: number[]; size?: 1 | 2; staticCount?: number; label?: string; color?: string }
export interface SealProps { letters: string; points?: 3 | 4 | 5 | 6 | 7; size?: 'md' | 'sm'; label?: string }
export interface SigilProps { letters: string; size?: 'sm' | 'md' | 'lg'; label?: string }
export interface AbilitySlotProps { icon?: IconName; key?: string; name?: string; cooldown?: number; seconds?: number; ready?: boolean; locked?: boolean; size?: 'md' | 'sm' }
export interface HealthBarProps { value: number; max: number; recent?: number; width?: number; tick?: number; showValue?: boolean }
export interface PoiseBarProps { value?: number; broken?: boolean }
export interface ChargeMeterProps { stage: 0 | 1 | 2 | 3 }
export interface ReticleProps {}
export declare function Panel(props: PanelProps): HTMLElement;
export declare function Button(props: ButtonProps): HTMLButtonElement;
export declare function Tooltip(props: TooltipProps): HTMLElement;
export declare function InventorySlot(props: InventorySlotProps): HTMLElement;
export declare function WritBar(props: WritBarProps): HTMLElement;
export declare function Inscription(props: InscriptionProps): HTMLElement;
export interface PromptProps { type?: 'inspect' | 'talk' | 'use' | 'station' | 'board' | 'sign' | 'pickup'; verb?: string; name: string; key?: string }
export declare function Prompt(props: PromptProps): HTMLElement;
export interface ToastProps { kind: 'skill-level' | 'writ-low' | 'writ-dark' | 'store-full' | 'pack-full'; skill?: 'woodcutting' | 'mining' | 'farming'; text: string }
export declare function Toast(props: ToastProps): HTMLElement;
export interface RingProps { value: number }
export declare function Ring(props: RingProps): HTMLElement;
export interface XpBarProps { value: number; width?: number }
export declare function XpBar(props: XpBarProps): HTMLElement;
/** Latin text as Choir-hand letter names (Dee's names), ' ' for spaces. */
export declare function spellChoir(text: string): string[];
/** Dee's 21 letter names in his order. */
export declare const choirHand: string[];
export declare function AbilitySlot(props: AbilitySlotProps): HTMLElement;
export declare function HealthBar(props: HealthBarProps): HTMLElement;
export declare function PoiseBar(props: PoiseBarProps): HTMLElement;
export declare function ChargeMeter(props: ChargeMeterProps): HTMLElement;
export declare function Reticle(props?: ReticleProps): HTMLElement;
export declare function Sigil(props: SigilProps): HTMLElement;
export declare function Seal(props: SealProps): HTMLElement;
export declare function Icon(name: IconName): SVGSVGElement;
/** False when the text spells the Tetragrammaton or the title read in its place in any script, either direction. */
/** strict: also blocks pixel look-alikes. choir: also blocks the Angelical word for Lord (Choir-hand text). Latin is checked folded J/Y→I, V/W→U, K→C. */
export declare function safeLetters(text: string, strict?: boolean, choir?: boolean): boolean;
/** A deterministic, filtered Name of `count` Old Letters, safe beside `context`. */
export declare function spellName(count: number, seed?: number, context?: string): string;
declare global { interface Window { IslandsUI: { Panel: typeof Panel; Button: typeof Button; Tooltip: typeof Tooltip; InventorySlot: typeof InventorySlot; WritBar: typeof WritBar; Inscription: typeof Inscription; spellChoir: typeof spellChoir; choirHand: string[]; AbilitySlot: typeof AbilitySlot; HealthBar: typeof HealthBar; PoiseBar: typeof PoiseBar; ChargeMeter: typeof ChargeMeter; Reticle: typeof Reticle; Sigil: typeof Sigil; Seal: typeof Seal; Icon: typeof Icon; Prompt: typeof Prompt; Toast: typeof Toast; Ring: typeof Ring; XpBar: typeof XpBar; safeLetters: typeof safeLetters; spellName: typeof spellName; letters: string; seal: string; icons: IconName[] } } }
