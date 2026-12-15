import { previewText } from "./redact-links.js";

// Library uploads can use the original filename as the ad headline. Cover the
// image/* and video/* extensions in mime-db plus browser and camera aliases.
const mediaExtensions = new Set(`jpg jpeg jpe jfif pjpeg pjp jfi jif png apng webp gif bmp dib svg svgz ico cur
  heic heics heif heifs avif avifs avci avcs tif tiff jxl jxr jp2 jpg2 j2k j2c jpc jpx jpf jpm jpgm jph jhc
  hej2 jaii jais jls jxra jxrs jxs jxsc jxsi jxss exr cgm drle dpx emf fits g3 ief ktx ktx2 btif btf pti sgi
  t38 tfx psd azv uvi uvvi uvg uvvg djvu djv sub dwg dxf fbs fpx fst mmr rlc dds mdi wdp npx b16 tap vtf wbmp
  xif pcx wmf 3ds dng ras cmx fh fhc fh4 fh5 fh7 jng sid pic pct pict pnm pbm pgm ppm rgb tga xbm xpm xwd
  raw arw cr2 cr3 nef nrw orf raf rw2 srw pef
  mp4 m4v mov qt webm mkv avi mpg mpeg mpe mp4v mpg4 m1v m2v m4s ts m2t m2ts mts ogv ogg 3gp 3gpp 3g2 3gpp2
  h261 h263 h264 h265 hevc jpgv mj2 mjp2 mjpeg mjpg uvh uvvh uvm uvvm uvp uvvp uvs uvvs uvv uvvv dvb fvt mxu
  m4u pyv uvu uvvu viv f4v fli flv mk3d mks mng asf asx vob wm wmv wmx wvx movie smv dv mxf rm rmvb`.split(/\s+/));

export function memberAdHeadline(headline?: string) {
  if (!headline) return undefined;
  const title = headline.trimEnd();
  const dot = title.lastIndexOf(".");
  return dot >= 0 && mediaExtensions.has(title.slice(dot + 1).toLowerCase()) ? undefined : headline;
}

/** Reuse the full link check for relative paths, including encoded query names. */
export function memberPreviewText(raw: string) {
  return previewText(raw).replace(/[^\s"<>]+/g, part => {
    if (/\b(?:api\/storage|_storage)\//i.test(part)) return "[link removed]";
    if (!/[?#%]/.test(part)) return part;
    return previewText("//preview.invalid/" + part) === "[link removed]" ? "[link removed]" : part;
  });
}
