// GT validates every locale with Intl.Locale and English Intl.DisplayNames, and selects every plural
// branch with Intl.PluralRules; Hermes has none of them, so plural messages would render as raw ICU.
// gt-react-native's Babel plugin would inject these; plain imports keep the Metro and Babel config unchanged.
import "@formatjs/intl-getcanonicallocales/polyfill";
import "@formatjs/intl-locale/polyfill";
import "@formatjs/intl-displaynames/polyfill";
import "@formatjs/intl-displaynames/locale-data/en";
import "@formatjs/intl-pluralrules/polyfill";
import "@formatjs/intl-pluralrules/locale-data/en";
import "@formatjs/intl-pluralrules/locale-data/de";
import "@formatjs/intl-pluralrules/locale-data/es";
import "@formatjs/intl-pluralrules/locale-data/fr";
import "@formatjs/intl-pluralrules/locale-data/ja";
import "@formatjs/intl-pluralrules/locale-data/ko";
import "@formatjs/intl-pluralrules/locale-data/pt";
import "@formatjs/intl-pluralrules/locale-data/ru";
import "@formatjs/intl-pluralrules/locale-data/sv";
import "@formatjs/intl-pluralrules/locale-data/zh";

// Catgirl Code: GT builds a new Intl.PluralRules for every plural message, and the polyfill matches
// the locale in JS each time: about half of startup JS with a long thread list. A PluralRules never
// changes after construction, so calls with equal plain arguments share one.
const MAX_CACHED_PLURAL_RULES = 64;

function isPlainArgument(value: unknown): boolean {
  if (value === undefined || typeof value === "string") return true;
  if (Array.isArray(value)) return value.every((item) => typeof item === "string");
  return (
    typeof value === "object" &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype &&
    Object.values(value).every((item) => item === undefined || typeof item !== "object")
  );
}

function cachePluralRules(): void {
  const original = Intl.PluralRules;
  const cache = new Map<string, Intl.PluralRules>();
  const cached: typeof Intl.PluralRules = new Proxy(original, {
    construct(target, args: unknown[], newTarget) {
      if (newTarget !== cached || !args.every(isPlainArgument)) {
        return Reflect.construct(target, args, newTarget);
      }
      const key = JSON.stringify(args);
      const hit = cache.get(key);
      if (hit !== undefined) return hit;
      if (cache.size >= MAX_CACHED_PLURAL_RULES) cache.clear();
      const rules: Intl.PluralRules = Reflect.construct(target, args);
      cache.set(key, rules);
      return rules;
    },
  });
  Object.defineProperty(Intl, "PluralRules", {
    value: cached,
    writable: true,
    enumerable: false,
    configurable: true,
  });
}

cachePluralRules();
