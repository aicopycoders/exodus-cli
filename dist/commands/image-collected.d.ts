export declare const collectedHelp = "exodus image collected <run-id> [--json]\nList all images from one scrape, newest first. JSON includes outside image links without query strings. Open saved files from the dashboard link.";
export declare const loopbackHelp = "exodus image loopback list [--json]\nexodus image loopback delete <id> [--yes --revision <hash>] [--json]\nList up to 15 recent analyses. Preview a deletion first. Confirmation deletes it immediately.";
export declare function collectedCommand(): Promise<void>;
