import postcss from 'postcss';
import { transform as lightningTransform } from 'lightningcss';

/**
 * Downlevels Tailwind CSS v4 output so it renders identically on older & Chinese
 * mobile browsers (WeChat X5, QQ, Quark, UC, Huawei/Xiaomi Android WebView,
 * iOS Safari 12–16.3, Chrome 60–110):
 *  - Unwraps @layer properties/theme/base/components/utilities in cascade order
 *  - Moves Tailwind's fallback --tw-* property defaults unconditionally onto *, ::before, ::after
 *  - Removes @supports (color: color-mix(...)) overrides so pure sRGB fallbacks apply
 *  - Strips `in oklab` / `in oklch` gradient interpolation spaces
 *  - Replaces logical properties (padding-inline, padding-block, margin-inline, margin-block, inset)
 *    with standard physical properties (works even with var()/calc())
 *  - Replaces standalone `rotate:` / `scale:` with `transform: rotate(...)` / `scale(...)`
 *  - Simplifies `:where(...)` / `:is(...)` utility wrappers (space-y, divide-y, group-hover, hidden)
 *  - Adds `100vh` fallback before `100dvh`
 *  - Runs LightningCSS downleveling (chrome 60 / safari 10 / ios_saf 10) for
 *    rgba() conversion, oklch->sRGB safety net, vendor prefixes, and minification.
 */
export function downlevelCssForMobile(rawCss, filename = 'style.css') {
  const root = postcss.parse(rawCss);

  // 1. Remove @supports (color: color-mix(...)) blocks (sRGB fallback rule is already right before it)
  root.walkAtRules('supports', (atRule) => {
    if (/color-mix\s*\(/i.test(atRule.params)) {
      atRule.remove();
    }
  });

  // 2. Unwrap @layer rules in order; unwrap Tailwind's @layer properties @supports guard unconditionally
  root.walkAtRules('layer', (layerRule) => {
    if (!layerRule.nodes || layerRule.nodes.length === 0) {
      layerRule.remove();
      return;
    }
    if (layerRule.params.trim() === 'properties') {
      const unwrapped = [];
      layerRule.each((child) => {
        if (child.type === 'atrule' && child.name === 'supports') {
          child.each((inner) => {
            if (inner.type === 'rule') {
              inner.selector = inner.selector
                .split(',')
                .map((s) => s.trim())
                .filter((s) => s && !s.includes('::backdrop'))
                .join(',');
            }
            unwrapped.push(inner.clone());
          });
        } else {
          unwrapped.push(child.clone());
        }
      });
      layerRule.replaceWith(unwrapped);
      return;
    }
    const children = layerRule.nodes.map((n) => n.clone());
    layerRule.replaceWith(children);
  });

  // 3. Remove @property rules (already covered by unconditional *, :before, :after defaults above)
  root.walkAtRules('property', (propRule) => {
    propRule.remove();
  });

  // 4. Simplify modern selector pseudo-classes that fail on Chrome < 88 / iOS < 14
  root.walkRules((rule) => {
    if (rule.selector.includes('::backdrop')) {
      const cleaned = rule.selector
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s && !s.includes('::backdrop'))
        .join(',');
      if (cleaned) rule.selector = cleaned;
    }

    // :where(.space-y-4>:not(:last-child)) -> .space-y-4>:not(:last-child)
    if (rule.selector.startsWith(':where(') && rule.selector.endsWith(')')) {
      const inner = rule.selector.slice(7, -1);
      if (inner.startsWith('.space-y-') || inner.startsWith('.divide-')) {
        rule.selector = inner;
      }
    }

    // :is(:where(.group):hover .group-hover\:...) -> .group:hover .group-hover\:...
    if (rule.selector.startsWith(':is(:where(.group):hover ') && rule.selector.endsWith(')')) {
      rule.selector = '.group:hover ' + rule.selector.slice(':is(:where(.group):hover '.length, -1);
    }

    if (rule.selector === '[hidden]:where(:not([hidden=until-found]))') {
      rule.selector = '[hidden]';
    }

    if (rule.selector === 'abbr:where([title])') {
      rule.selector = 'abbr[title]';
    }

    if (rule.selector.includes('input:where([type=button],[type=reset],[type=submit])')) {
      rule.selector = rule.selector.replace(
        'input:where([type=button],[type=reset],[type=submit])',
        'input[type=button],input[type=reset],input[type=submit]',
      );
    }
  });

  // 5. Lower logical properties, standalone rotate/scale, oklab gradients, and 100dvh
  root.walkDecls((decl) => {
    const prop = decl.prop;
    const val = decl.value;

    if (/\bin\s+okl(?:ab|ch)\b/i.test(val)) {
      decl.value = val.replace(/\s+in\s+okl(?:ab|ch)\b/gi, '');
    }

    if (decl.value.includes('100dvh')) {
      decl.cloneBefore({ value: decl.value.replace(/100dvh/g, '100vh') });
    }

    if (prop === 'padding-inline') {
      decl.cloneBefore({ prop: 'padding-left', value: decl.value });
      decl.cloneBefore({ prop: 'padding-right', value: decl.value });
      decl.remove();
      return;
    }
    if (prop === 'padding-block') {
      decl.cloneBefore({ prop: 'padding-top', value: decl.value });
      decl.cloneBefore({ prop: 'padding-bottom', value: decl.value });
      decl.remove();
      return;
    }
    if (prop === 'padding-inline-start') {
      decl.prop = 'padding-left';
      return;
    }
    if (prop === 'margin-inline') {
      decl.cloneBefore({ prop: 'margin-left', value: decl.value });
      decl.cloneBefore({ prop: 'margin-right', value: decl.value });
      decl.remove();
      return;
    }
    if (prop === 'margin-block') {
      decl.cloneBefore({ prop: 'margin-top', value: decl.value });
      decl.cloneBefore({ prop: 'margin-bottom', value: decl.value });
      decl.remove();
      return;
    }
    if (prop === 'margin-block-start') {
      decl.prop = 'margin-top';
      return;
    }
    if (prop === 'margin-block-end') {
      decl.prop = 'margin-bottom';
      return;
    }
    if (prop === 'margin-inline-end') {
      decl.prop = 'margin-right';
      return;
    }
    if (prop === 'inset') {
      decl.cloneBefore({ prop: 'top', value: decl.value });
      decl.cloneBefore({ prop: 'right', value: decl.value });
      decl.cloneBefore({ prop: 'bottom', value: decl.value });
      decl.cloneBefore({ prop: 'left', value: decl.value });
      decl.remove();
      return;
    }
    if (prop === 'rotate') {
      decl.prop = 'transform';
      decl.value = `rotate(${decl.value})`;
      return;
    }
    if (prop === 'scale') {
      decl.prop = 'transform';
      decl.value = `scale(${decl.value})`;
      return;
    }
  });

  const preprocessed = root.toString();

  // 6. Run LightningCSS downleveling to Chrome 60 / iOS Safari 10 / Android 60
  //    (converts #rrggbbaa & #0000 -> rgba(), lowers any residual modern color syntax, adds prefixes)
  const { code } = lightningTransform({
    filename,
    code: Buffer.from(preprocessed),
    minify: true,
    targets: {
      chrome: 60 << 16,
      safari: 10 << 16,
      ios_saf: 10 << 16,
      android: 60 << 16,
    },
  });

  return Buffer.from(code).toString('utf8');
}

/**
 * Vite plugin that downlevels every emitted CSS bundle for maximum mobile compatibility.
 */
export function mobileCssCompatPlugin() {
  return {
    name: 'mobile-css-compat',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const [fileName, chunk] of Object.entries(bundle)) {
        if (chunk.type === 'asset' && fileName.endsWith('.css')) {
          const source = typeof chunk.source === 'string' ? chunk.source : Buffer.from(chunk.source).toString('utf8');
          chunk.source = downlevelCssForMobile(source, fileName);
        }
      }
    },
  };
}
