// How the settings reach the page: attributes on <html>, which globals.css acts on.
import { PREFS_COOKIE, type Prefs } from './prefs'

/** An attribute for each setting that isn't the usual one. */
export const attributesOf = (p: Prefs): Record<string, string | null> => ({
  lang: p.language,
  'data-text': p.textSize === 'm' ? null : p.textSize,
  'data-controls': p.controlSize === 'm' ? null : p.controlSize,
  'data-contrast': p.highContrast ? '' : null,
  'data-simple': p.simpleView ? '' : null,
  'data-labels': p.iconLabels ? '' : null,
  'data-motion': p.lessMotion ? 'less' : null,
})

export function applyPrefs(prefs: Prefs, root: HTMLElement) {
  for (const [name, value] of Object.entries(attributesOf(prefs)))
    if (value === null) root.removeAttribute(name)
    else root.setAttribute(name, value)
}

/**
 * The same, for the page's own HTML, so that it never shows in the usual size first. It runs before anything else is
 * loaded, so it stands alone: keep it in step with `attributesOf`.
 */
export const PREFS_SCRIPT = `try{var m=document.cookie.match(/(?:^|; )${PREFS_COOKIE}=([^;]*)/);if(m){var p=JSON.parse(decodeURIComponent(m[1])),h=document.documentElement,a=function(n,v){v===null?h.removeAttribute(n):h.setAttribute(n,v)},s=function(v){return v==='l'||v==='xl'?v:null},f=function(v){return v===true?'':null};if(p.language==='hi'||p.language==='gu')h.lang=p.language;a('data-text',s(p.textSize));a('data-controls',s(p.controlSize));a('data-contrast',f(p.highContrast));a('data-simple',f(p.simpleView));a('data-labels',f(p.iconLabels));a('data-motion',p.lessMotion===true?'less':null)}}catch(e){}`
