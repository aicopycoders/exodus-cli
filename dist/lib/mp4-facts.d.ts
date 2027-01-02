export declare const MOST_FILM_BYTES = 100000000;
export declare const FILM_HEAD_BYTES = 1000000;
export interface FilmFacts {
    seconds: number;
    width: number;
    height: number;
}
export type FilmRead = FilmFacts | {
    fault: string;
};
export declare const FILM_TOO_LARGE = "This film is over 100 MB. Make a smaller MP4.";
export declare function filmFacts(head: Uint8Array, fileBytes: number, workflow?: "video-swipe"): FilmRead;
