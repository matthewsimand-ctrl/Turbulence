// Apron ground vehicles for the bin-lock puzzle (see binLock.js). Each builder returns a THREE.Group in
// vehicle space (+x front, sides facing ±z, ground at y = 0) with userData.eye: the height, in metres,
// that the 'look outside' view should aim at.
import { buildFuelTruck } from './fuelTruck.js';
import { buildCateringTruck } from './cateringTruck.js';
import { buildBeltLoader } from './beltLoader.js';
import { buildBaggageTrain, buildBaggageCart } from './baggageTrain.js';
import { buildStairTruck } from './stairTruck.js';
import { buildTrafficCones } from './trafficCones.js';

const BUILDERS = {
  'fuel truck': buildFuelTruck, 'catering truck': buildCateringTruck, 'belt loader': buildBeltLoader,
  'baggage cart': buildBaggageTrain, 'stair truck': buildStairTruck, 'traffic cone': buildTrafficCones,
  'baggage cart single': buildBaggageCart,
};
export function buildGroundVehicle(type, opts = {}) {
  const make = BUILDERS[type];
  if (!make) throw new Error(`No ground vehicle called ${type}`);
  const g = make(opts);
  // Already merged one mesh per material, and the grime lives in vertex colours that static batching would drop
  g.userData.noBatch = true;
  return g;
}
