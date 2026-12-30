// The three stations of the island. Each stands for one kind of project in the portfolio. They are part of the island model, with a name board each;
// this finds where the train stops at each, lights their lamps at night, and moves the robot arm and the dish at Robotics.
import { PointLight, Quaternion, Vector3, type Group, type Object3D } from 'three';
import type { Island } from './island';
import type { Track } from './track';

export type StationId = 'robotics' | 'metering' | 'blog';
export interface Station { id: StationId; /** Where along the track. */ s: number; /** Where its name floats, in the frame of the island. */ anchor: Vector3 }

// The node of each station in the model, and where its name floats: over which node, and how high.
const PLACES: { id: StationId; node: string; over: string; label: number }[] = [
  { id: 'blog', node: 'station_blog', over: 'pergola', label: 3.4 },
  { id: 'metering', node: 'station_metering', over: 'station_shelter', label: 3.4 },
  { id: 'robotics', node: 'station_robotics', over: 'solar_stop_shelter', label: 3.4 }
];
// Lamps that light the ground at night: the nodes of the model that mark a lamp, and how strong each is.
const LAMPS: [string, number][] = [
  ['light_name_board_blog', 1], ['light_name_board_metering', 1], ['light_name_board_robotics', 1], ['light_station_lamp', 1.2], ['light_street_lamp_1', 1.2],
  ['light_street_lamp_2', 1.2], ['light_garden_lantern', 1], ['light_cottage', 1.3]
];

export function buildStations(group: Group, track: Track, island: Island) {
  const lamps: [PointLight, number][] = [], moves: ((time: number) => void)[] = [];
  // A stop is given in seconds of the lap that the model's own animation took; the track begins where that lap began.
  const lap = island.node('train').userData.lap as number;
  const list: Station[] = PLACES.map(place => ({
    id: place.id, s: (island.node(place.node).userData.train_lap_stop as number) / lap * track.length, anchor: island.at(place.over).setY(place.label)
  }));

  for (const [name, strength] of LAMPS) {
    const lamp = new PointLight(0xffc56b, 0, 8, 1.5);
    island.at(name, lamp.position);
    group.add(lamp);
    lamps.push([lamp, strength]);
  }

  /** Turns a part by the angles that `turn` gives for this moment, from how it stands in the model. */
  const mover = (part: Object3D, turn: (time: number) => [number, number, number]) => {
    const rest = part.quaternion.clone(), by = new Quaternion(), axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
    moves.push(time => {
      part.quaternion.copy(rest);
      turn(time).forEach((angle, i) => { if (angle) part.quaternion.multiply(by.setFromAxisAngle(axes[i], angle)); });
    });
  };
  // Robotics. The arm swings a little and bends at its elbow, which the lower arm carries; the dish on the tower looks around.
  const lower = island.take('robot_arm_lower'), upper = lower.children.find(c => c.userData.name === 'robot_arm_upper'), dish = island.take('lab_dish');
  group.add(lower, dish);
  const reach = (time: number) => 0.5 - 0.5 * Math.cos(time * 0.5);
  mover(lower, time => [0, 0.35 * Math.sin(time * 0.23), -0.16 * reach(time)]);       // it stays clear of the train
  if (upper) mover(upper, time => [0, 0, 0.3 * reach(time) * (0.75 + 0.25 * Math.sin(time * 1.3))]);
  mover(dish, time => [0, 0.6 * Math.sin(time * 0.13), 0]);

  return {
    list,
    update(time: number) { for (const move of moves) move(time); },
    /** 0 is day, 1 is night. `lights`: whether the lamps take part. A lamp that is off still costs time for every pixel, so by day they do not. */
    setNight(k: number, lights: boolean) {
      for (const [l, strength] of lamps) { l.intensity = 7 * strength * k; l.visible = lights; }
    }
  };
}
