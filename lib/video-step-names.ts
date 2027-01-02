/** The commands a video swipe reports. The CLI sends only these names and the server accepts only these. */
export const VIDEO_STEPS: ReadonlySet<string> = new Set(["brand pull", "video song pick",
  ..."setup-context products find starts guide read ready estimate quote models actor location prop voice song clip".split(" ").map(s => "video " + s),
  ..."start status save approve import limit feedback finish pull depends use".split(" ").map(s => "video sheet " + s),
  ..."hooks write versions ideas outline show open check save feedback".split(" ").map(s => "script " + s)]);
