// All the knobs for the night rating and the visibility rules live here.
// Scores are 0..1; the final score is the weighted mean of the components that have data.

export const RATING = {
  weights: {
    clouds: 0.55, // mean clear sky over the dark hours
    hours: 0.15, // how many clear dark hours there are
    seeing: 0.2, // upper-air (jet stream) wind as a turbulence indicator
    haze: 0.1, // visibility and humidity
  },

  // Hours are rated while the Sun is below this altitude (nautical twilight).
  darkSunAlt: -12,

  // Effective cloud for an hour = max(low, mid, highCloudFactor * high).
  // Thin high cloud dims planets far less than low or mid cloud.
  highCloudFactor: 0.6,
  // An hour counts as "clear" below this effective cloud cover (%).
  clearCloudPct: 30,
  // Clear dark hours needed for full marks on the "hours" component.
  fullMarksClearHours: 4,

  // Wind speed at 250 hPa, in knots. At or below `goodKn` scores 1, at or above `badKn` scores 0.
  jet: { goodKn: 30, badKn: 100 },

  // Visibility (metres) and relative humidity (%) ranges, scored linearly between good and bad.
  haze: { visGoodM: 20000, visBadM: 5000, rhGood: 80, rhBad: 97 },

  // Score thresholds, calibrated for a light-polluted city sky: "Excellent" means excellent for here.
  thresholds: { excellent: 0.8, good: 0.6, fair: 0.4 },

  // Fewer clear dark hours than this means Poor, whatever the other scores.
  minClearHours: 1,
  // If no target is above the minimum altitude during a clear dark hour, cap the rating here.
  capWhenNoTargets: 'Fair' as const,
};

export const VIEW = {
  // An object counts as visible / its best time is found while the Sun is below this altitude.
  // Civil twilight: planets and the Moon are easy to see once the Sun is 6° down.
  visibleSunAlt: -6,
  // On the charts, hours with effective cloud at or above this (%) are marked cloudy.
  cloudyPct: 50,
  // Altitude curve sampling step, in minutes.
  sampleMinutes: 10,
  // Nights in the switcher (tonight + 30).
  totalNights: 31,
  // Nights that get a weather rating (tonight + 4).
  ratedNights: 5,
  // From this night index on, ratings are flagged as low confidence (nights 4 and 5).
  lowConfidenceFrom: 3,
  // Minimum useful altitude, in degrees: buildings and haze hide the low sky in a city.
  minAlt: 20,
};

export type RatingConfig = typeof RATING;
export type Label = 'Poor' | 'Fair' | 'Good' | 'Excellent';
