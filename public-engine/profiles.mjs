// Native skill settings selected by minimising deviation from a linear Elo grid.
// Conventional-chess fit, shifted to skill 20 = 2800; not measured variant Elo.
export const skills = Object.freeze([-20,-11,-6,-4,-3,-2,-1,0,1,3,4,6,7,9,11,12,14,16,18,20]);
export const estimatedElos = Object.freeze([347,480,622,727,807,917,1053,1196,1339,1544,1634,1804,1884,2039,2187,2259,2399,2536,2669,2800]);
export const profiles = Object.fromEntries(skills.map((skill, i) => [i + 1, {
  profile: {nodes: 1048576, depth: 20, skill, blunder: 0},
  estimatedElo: estimatedElos[i],
  provisional: true
}]));
