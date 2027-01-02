export const KINDS = { "whip-left": 0.25, "whip-right": 0.25, "slide-up": 0.3, zoom: 0.33, flash: 0.21, dissolve: 0.25 };
export const both = kind => !["zoom", "flash"].includes(kind);

export function joinPictures(video, pieces, parts, W, H, FPS, dissolveFrame = "N") {
  // Each piece is taken apart into head, body and tail; a transition is made of the old tail and the new head.
  const order = [], cutOut = (i, name, from, to) => parts[i].read?.(name, from, to) ??
    `[${name}${i}_]trim=start_frame=${from}:end_frame=${to},setpts=N/${FPS}/TB`;
  const each = (n, value, filter) => Array.from({ length: n }, (_, k) => [k, Math.round(value(k))]).filter(([, v]) => v > 0).map(([k, v]) => `,${filter(v)}:enable='eq(n,${k})'`).join("");
  pieces.forEach((p, i) => {
    const { pre } = parts[i], into = p.join, away = pieces[i + 1]?.join;
    const from = pre + (into?.b ?? 0), to = pre + p.frames - (away?.a ?? 0);
    const names = [into && "h", from < to && "m", away && "t"].filter(Boolean);
    if (!parts[i].read) video.push(`[p${i}]${names.length > 1 ? `split=${names.length}` : "null"}${names.map(n => `[${n}${i}_]`).join("")}`);
    if (into) {
      const { kind, a, b } = into, n = a + b, old = parts[i - 1], tail = cutOut(i - 1, "t", old.pre + pieces[i - 1].frames - a, old.frames), head = cutOut(i, "h", 0, pre + b);
      const soft = k => { const v = (k + 1) / (n + 1); return v * v * (3 - 2 * v); }, S = `((n+1)/${n + 1})*((n+1)/${n + 1})*(3-2*(n+1)/${n + 1})`, speed = k => soft(k + 0.5) - soft(k - 0.5);
      const closer = z => `,zoompan=z='1+0.6*pow(${z},2)':x='(iw-iw/zoom)*0.5':y='(ih-ih/zoom)*0.45':d=1:s=${W}x${H}:fps=${FPS}`;
      if (kind === "zoom") video.push(`${tail}${closer(`(on+1)/${a}`)}${each(a, k => 14 * ((k + 1) / a) ** 2, v => `gblur=sigma=${v}`)},setsar=1,format=yuv420p[x${i}a]`, `${head}${closer(`(${b}-on)/${b}`)}${each(b, k => 14 * ((b - k) / b) ** 2, v => `gblur=sigma=${v}`)},setsar=1,format=yuv420p[x${i}b]`);
      else if (kind === "flash") {
        const light = v => `lutyuv=y='val+(235-val)*${v}/100':u='val+(128-val)*${v}/100':v='val+(128-val)*${v}/100'`;
        video.push(`${tail}${each(a, k => 60 * (k + 1) / a, light)},format=yuv420p[x${i}a]`, `${head}${each(b, k => 88 * ((b - k) / b) ** 1.5, light)},format=yuv420p[x${i}b]`);
      }
      else {
        video.push(`${tail},format=yuv444p[x${i}o]`, `${head},format=yuv444p[x${i}n]`);
        if (kind === "dissolve") video.push(`[x${i}o][x${i}n]blend=all_expr='A+(B-A)*${dissolveFrame}/${n + 1}',setsar=1,format=yuv420p[x${i}a]`);
        // Both shots side by side, the frame runs across, blurred along its way as far as it moves in half a picture.
        else if (kind === "slide-up") video.push(`[x${i}o][x${i}n]vstack${each(n, k => H * speed(k) * 0.12, v => `gblur=sigma=0.1:sigmaV=${v}`)},crop=${W}:${H}:0:'${H}*${S}',setsar=1,format=yuv420p[x${i}a]`);
        else video.push(`${kind === "whip-left" ? `[x${i}o][x${i}n]` : `[x${i}n][x${i}o]`}hstack${each(n, k => W * speed(k) * 0.3, v => `gblur=sigma=${v}:sigmaV=0.1`)},crop=${W}:${H}:'${W}*${kind === "whip-left" ? S : `(1-${S})`}':0,setsar=1,format=yuv420p[x${i}a]`);
      }
      order.push(`[x${i}a]`, ...(both(kind) ? [] : [`[x${i}b]`]));
    }
    if (from < to) {
      video.push(`${cutOut(i, "m", from, to)}[y${i}]`);
      order.push(`[y${i}]`);
    }
  });
  return order;
}
