// One easing family and a few springs, so everything moves like the same film.
export const EASE = [0.16, 1, 0.3, 1] as const; // settles gently: arrivals, reveals
export const EASE_IN_OUT = [0.32, 0.72, 0, 1] as const; // travelling between two places
export const SPRING = { type: "spring", stiffness: 380, damping: 34 } as const; // pills, toggles
export const SPRING_POP = { type: "spring", stiffness: 520, damping: 18, mass: 0.7 } as const; // heart and bookmark
export const DUR = { quick: 0.2, base: 0.45, slow: 0.9 } as const;
