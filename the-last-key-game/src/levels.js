// Level definitions. The house stays the same, but the keys move and Granny gets worse.
// Every level uses three keys, one for each padlock on the front door.

export const KEY_SPOTS = {
  // Ground floor
  hall: { name: 'Hall key', where: 'Foot of the stairs', x: 5.5, z: -3.45, floor: 'ground' },
  red: { name: 'Red room key', where: 'Red room', x: 16.9, z: -7.6, floor: 'ground' },
  side: { name: 'Side room key', where: 'Side room', x: -5.3, z: 6.8, floor: 'ground' },
  // Upper floor (PL2)
  upperBack: { name: 'Back room key', where: 'Upstairs back room', x: 6.65, z: -13.65, floor: 'upper' },
  upperLanding: { name: 'Landing key', where: 'Upstairs landing', x: 8.15, z: -13.65, floor: 'upper' },
  upperHall: { name: 'Upstairs hall key', where: 'Upstairs hall', x: 9.05, z: -7.95, floor: 'upper' },
  upperFront: { name: 'Front room key', where: 'Upstairs front room', x: 2.9, z: -2.4, floor: 'upper' },
};

// Granny walks a loop through these points. The first point is her start of the loop.
// A third value of 'upper' puts the point on the upper floor; she walks there over the main stairs.
const HOUSE_PATROL = [
  [18.2, -6.8], [10.2, -13.2], [14.6, -8.2], [10.1, -10.0], [7.2, -6.4],
  [6.4, -8.6], [5.4, 1.9], [0.2, -3.4], [-5.3, 1.2], [-5.1, 6.4],
];
// Ground loop plus the upper landing, the upstairs hall and the front room.
const UPSTAIRS_PATROL = [
  [14.6, -8.2], [10.2, -13.2], [7.2, -6.4], [6.4, -8.6], [5.4, 1.9],
  [8.15, -13.3, 'upper'], [9.05, -7.95, 'upper'], [2.9, -2.4, 'upper'],
  [-5.3, 1.2], [-5.1, 6.4],
];
// Same rooms, but she stays close to the staircase and walks the upper floor.
const STAIR_PATROL = [
  [0.2, -3.4], [5.4, 1.9], [8.15, -13.3, 'upper'], [9.05, -7.95, 'upper'],
  [2.9, -2.4, 'upper'], [7.2, -6.4], [10.1, -10.0], [-5.3, 1.2], [-5.1, 6.4], [14.6, -8.2],
];

export const LEVELS = [
  {
    id: 'ground', label: 'Level 1', name: 'The Ground Floor',
    blurb: 'Three keys on the ground floor. Learn the house.',
    keys: ['hall', 'red', 'side'],
    grannyStart: [17.0, -8.2], waypoints: HOUSE_PATROL,
    enemy: { speed: 1.0, hearing: 1.0, sight: 1.0 },
  },
  {
    id: 'upstairs', label: 'Level 2', name: 'Upstairs',
    blurb: 'Two keys are on the upper floor. She follows you up the stairs.',
    keys: ['red', 'upperLanding', 'upperFront'],
    grannyStart: [14.6, -8.2], waypoints: UPSTAIRS_PATROL,
    enemy: { speed: 1.08, hearing: 1.1, sight: 1.05 },
  },
  {
    id: 'midnight', label: 'Level 3', name: 'Midnight',
    blurb: 'All three keys are upstairs. She hunts on both floors.',
    keys: ['upperLanding', 'upperHall', 'upperFront'],
    grannyStart: [0.2, -3.4], waypoints: STAIR_PATROL,
    enemy: { speed: 1.16, hearing: 1.2, sight: 1.1 },
  },
  {
    id: 'longnight', label: 'Level 4', name: 'The Long Night',
    blurb: 'Two keys upstairs, one in the red room. She is fast and hears everything.',
    keys: ['upperBack', 'upperFront', 'red'],
    grannyStart: [14.6, -8.2], waypoints: STAIR_PATROL,
    enemy: { speed: 1.26, hearing: 1.3, sight: 1.18 },
  },
];
