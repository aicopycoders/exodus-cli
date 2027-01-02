// English cardinals, including "eighteen hundred and eighty". Keep units on prices:
// a count of 27 bottles is no evidence for a price of $27.
const small =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const tens = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const scales = new Map([
  ["thousand", 1000],
  ["million", 1e6],
  ["billion", 1e9],
]);
const units = new Map([
  ["dollar", "$"],
  ["dollars", "$"],
  ["usd", "$"],
  ["pound", "£"],
  ["pounds", "£"],
  ["gbp", "£"],
  ["euro", "€"],
  ["euros", "€"],
  ["eur", "€"],
  ["percent", "%"],
  ["%", "%"],
  ["cent", "¢"],
  ["cents", "¢"],
]);

function cardinal(tokens: string[], start: number) {
  let total = 0,
    group = 0,
    end = start,
    scale = Infinity;
  for (let i = start; i < tokens.length; i++) {
    const t = tokens[i],
      previous = tokens[i - 1];
    const article = t === "a" && (tokens[i + 1] === "hundred" || scales.has(tokens[i + 1]));
    const n = article ? 1 : small.indexOf(t),
      ten = tens.indexOf(t),
      factor = scales.get(t);
    if (t === "and" && i > start && (previous === "hundred" || scales.has(previous))) continue;
    // Skip the word "zero" in copy such as "zero spend". Digits are parsed separately.
    if (n > 0 && (group % 100 === 0 || (n < 10 && tens.includes(previous)))) group += n;
    else if (ten >= 0 && group % 100 === 0) group += (ten + 2) * 10;
    else if (t === "hundred" && group > 0 && group < 100) group *= 100;
    else if (factor && factor < scale && group) {
      total += group * factor;
      scale = factor;
      group = 0;
    } else break;
    end = i + 1;
  }
  return { value: total + group, end };
}

export function amounts(text: string): string[] {
  const tokens = text.toLowerCase().match(/[$€£¥%¢]|\d+(?:,\d{3})*(?:\.\d+)?|[a-z]+|[^\s\-‐‑]/gu) ?? [];
  const found: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    let value = /^\d/.test(t) ? Number(t.replaceAll(",", "")) : NaN;
    const before = tokens[i - 1];
    if (!Number.isFinite(value)) {
      const n = cardinal(tokens, i);
      if (n.end === i) continue;
      value = n.value;
      i = n.end - 1;
    }
    const prefix = /^[$€£¥]$/.test(before) ? before : /^(usd|eur|gbp)$/.test(before) ? units.get(before) : "";
    const suffix = units.get(tokens[i + 1]);
    const unit = prefix || suffix || "";
    if (t === "one" && value === 1 && !unit) continue;
    if (suffix) i++;
    if (unit === "$" && suffix === "$") {
      const j = i + (tokens[i + 1] === "and" ? 2 : 1);
      const n = cardinal(tokens, j);
      const cents = n.end > j ? n.value : Number(tokens[j]);
      const end = Math.max(n.end, j + 1);
      if (Number.isInteger(cents) && cents >= 0 && cents < 100 && units.get(tokens[end]) === "¢") {
        value = (Math.round(value * 100) + cents) / 100;
        i = end;
      }
    }
    found.push(unit === "%" ? value + "%" : unit === "¢" ? "$" + value / 100 : unit + value);
  }
  return found;
}

// Ignore ids, scores, filenames, examples in buyer notes, counts and gap explanations in a brand pull.
export function evidence(text: string): string {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return text;
  }
  const p = data?.product ?? data;
  if (!p || typeof p !== "object") return text;
  if (data?.gaps && !data.product) return "";
  return Object.entries(p)
    .flatMap(([key, value]) => {
      if (/^(productId|id|photo|photos|photoCount|hasPackPhoto)$/.test(key)) return [];
      if (/^price$/i.test(key) && /^\d+(\.\d+)?$/.test(String(value))) return ["$" + value];
      return [JSON.stringify(value)];
    })
    .join("\n");
}
