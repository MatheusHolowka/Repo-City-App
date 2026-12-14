import { Component, computed, input } from '@angular/core';
import {
  type SimpleIcon,
  siAngular,
  siApachegroovy,
  siAstro,
  siC,
  siClojure,
  siCmake,
  siCoffeescript,
  siCommonlisp,
  siCplusplus,
  siCrystal,
  siCss,
  siD,
  siDart,
  siDelphi,
  siDocker,
  siDotnet,
  siElixir,
  siElm,
  siErlang,
  siFortran,
  siFsharp,
  siGleam,
  siGnubash,
  siGnuemacs,
  siGo,
  siGodotengine,
  siHandlebarsdotjs,
  siHaskell,
  siHaxe,
  siHcl,
  siHtml5,
  siJavascript,
  siJulia,
  siJupyter,
  siKotlin,
  siLatex,
  siLess,
  siLua,
  siMarkdown,
  siMdx,
  siNim,
  siNixos,
  siNvidia,
  siOcaml,
  siOdin,
  siOpengl,
  siOpenjdk,
  siPerl,
  siPhp,
  siPug,
  siPurescript,
  siPython,
  siR,
  siRacket,
  siReason,
  siRescript,
  siRuby,
  siRust,
  siSass,
  siScala,
  siSolidity,
  siStylus,
  siSvelte,
  siSwift,
  siTerraform,
  siTypescript,
  siV,
  siVim,
  siVuedotjs,
  siWebassembly,
  siYaml,
  siZig,
} from 'simple-icons';

/**
 * GitHub's language names (linguist), lower-cased, to the Simple Icons logo
 * the programming-badges collection uses for them. A language not listed
 * gets a badge without a logo, in its GitHub color.
 */
const ICONS: Readonly<Record<string, SimpleIcon>> = {
  javascript: siJavascript,
  typescript: siTypescript,
  python: siPython,
  java: siOpenjdk,
  'c#': siDotnet,
  'c++': siCplusplus,
  c: siC,
  go: siGo,
  rust: siRust,
  ruby: siRuby,
  php: siPhp,
  kotlin: siKotlin,
  swift: siSwift,
  dart: siDart,
  shell: siGnubash,
  html: siHtml5,
  css: siCss,
  scss: siSass,
  sass: siSass,
  less: siLess,
  stylus: siStylus,
  vue: siVuedotjs,
  svelte: siSvelte,
  astro: siAstro,
  lua: siLua,
  elixir: siElixir,
  erlang: siErlang,
  haskell: siHaskell,
  scala: siScala,
  r: siR,
  'jupyter notebook': siJupyter,
  dockerfile: siDocker,
  zig: siZig,
  nim: siNim,
  julia: siJulia,
  perl: siPerl,
  clojure: siClojure,
  ocaml: siOcaml,
  'f#': siFsharp,
  groovy: siApachegroovy,
  mdx: siMdx,
  markdown: siMarkdown,
  solidity: siSolidity,
  nix: siNixos,
  hcl: siHcl,
  terraform: siTerraform,
  cmake: siCmake,
  fortran: siFortran,
  crystal: siCrystal,
  elm: siElm,
  v: siV,
  gdscript: siGodotengine,
  tex: siLatex,
  'vim script': siVim,
  'emacs lisp': siGnuemacs,
  handlebars: siHandlebarsdotjs,
  purescript: siPurescript,
  rescript: siRescript,
  reason: siReason,
  gleam: siGleam,
  cuda: siNvidia,
  glsl: siOpengl,
  webassembly: siWebassembly,
  pug: siPug,
  delphi: siDelphi,
  racket: siRacket,
  'common lisp': siCommonlisp,
  d: siD,
  haxe: siHaxe,
  odin: siOdin,
  coffeescript: siCoffeescript,
  yaml: siYaml,
  angular: siAngular,
};

export function languageIcon(language: string | null): SimpleIcon | null {
  return language ? (ICONS[language.toLowerCase()] ?? null) : null;
}

/** WCAG relative luminance of a #rrggbb color. */
export function luminance(hex: string): number {
  const value = hex.replace('#', '');
  const channel = (i: number) => {
    const c = parseInt(value.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const INK_DARK = luminance('#111111');

/** White or near-black, whichever reads better on `background`. */
export function inkOn(background: string): '#ffffff' | '#111111' {
  const l = luminance(background);
  return contrast(l, 1) >= contrast(l, INK_DARK) ? '#ffffff' : '#111111';
}

/**
 * The brand color, darkened just enough for its ink to reach WCAG AA (4.5:1).
 * Most brand colors pass as they are; a few mid-tones need a nudge.
 */
export function readableBackground(hex: string): string {
  let current = hex;
  for (let k = 0.96; k > 0.3; k -= 0.04) {
    const l = luminance(current);
    if (Math.max(contrast(l, 1), contrast(l, INK_DARK)) >= 4.5) return current;
    current = scale(hex, k);
  }
  return current;
}

function scale(hex: string, k: number): string {
  const value = hex.replace('#', '');
  return (
    '#' +
    [0, 2, 4]
      .map((i) => Math.round(parseInt(value.slice(i, i + 2), 16) * k))
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
  );
}

const FALLBACK = '#57606a';

/**
 * The repository's main language as a "for-the-badge" badge, in the style of
 * the programming-badges collection: the language's logo and name on its
 * brand color.
 */
@Component({
  selector: 'app-language-badge',
  host: { class: 'inline-flex' },
  template: `
    <span
      class="inline-flex items-center gap-1.5 rounded-[5px] px-2.5 py-1 text-[11px] leading-none font-bold tracking-[0.12em] uppercase shadow-sm"
      [style.background]="background()"
      [style.color]="ink()"
    >
      @if (icon(); as logo) {
        <svg viewBox="0 0 24 24" class="size-3.5 shrink-0" [style.fill]="ink()" aria-hidden="true">
          <path [attr.d]="logo.path" />
        </svg>
      }
      {{ language() }}
    </span>
  `,
})
export class LanguageBadge {
  readonly language = input.required<string>();
  /** GitHub's own color for the language, used when there is no logo. */
  readonly color = input<string | null>(null);

  protected readonly icon = computed(() => languageIcon(this.language()));
  protected readonly background = computed(() => {
    const icon = this.icon();
    return readableBackground(icon ? `#${icon.hex}` : (this.color() ?? FALLBACK));
  });
  protected readonly ink = computed(() => inkOn(this.background()));
}
