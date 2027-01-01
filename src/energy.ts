/** A rest day's burn and the calorie goal and max that leave the wanted deficits. Workouts are added on top. */
export function energyPlan(bmr: number, activity: number, deficitGoal: number, deficitMin: number) {
  const burn = Math.round(bmr * activity);
  return { burn, kcal: burn - Math.round(deficitGoal), kcal_max: burn - Math.round(deficitMin) };
}

/** For recomp the goal is what gets burned: eating a little under it is on target, a little over is close. */
export function recompPlan(bmr: number, activity: number, deficit: number, surplus: number) {
  const burn = Math.round(bmr * activity);
  return { burn, kcal: burn, kcal_max: burn + Math.round(surplus), floor: burn - Math.round(deficit) };
}
