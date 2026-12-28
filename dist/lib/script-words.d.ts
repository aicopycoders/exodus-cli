export interface SpokenWords {
    words: string;
    left: string[];
    ads?: number;
}
export declare function spokenWords(text: string): SpokenWords;
