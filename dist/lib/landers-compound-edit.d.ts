export declare const compoundEditSwitches: {
    'compound-edit-propose': string[];
    'compound-edit-open': string[];
    'compound-edit-apply': string[];
    'compound-edit-dismiss': string[];
};
export declare const compoundEditHelp = "  exodus landers compound-edit-propose PAGE --version CURRENT --direction TEXT --file SCENE.png --request-key UUID\n      Move the offer before the hero, shorten the exact opening sentence, and use your PNG for the mechanism. Repeat this exact request after interruption.\n  exodus landers compound-edit-open PAGE --version CURRENT --proposal REQUEST --out NEW.html\n      Open the returned local file link yourself. This is an inert private snapshot, not a live checkout. Keep its sibling .review.json.\n  exodus landers compound-edit-apply PAGE --version CURRENT --proposal REQUEST --preview NEW.html --yes\n  exodus landers compound-edit-dismiss PAGE --version CURRENT --proposal REQUEST --preview NEW.html --yes\n      Decide only the displayed snapshot. Repeat the same decision to read its receipt. No provider or payment.";
type Command = keyof typeof compoundEditSwitches;
export declare function compoundEditCommand(command: Command, pageId: string | undefined, flags: Record<string, string | boolean>): Promise<string>;
export {};
