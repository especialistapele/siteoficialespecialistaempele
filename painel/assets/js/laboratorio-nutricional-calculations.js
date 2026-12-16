export function calculateRecipeScale({ nutrientPerServing, servings, targetAmount, ingredients = [], totalMassG = null, totalVolumeMl = null }) {
  const nutrient = Number(nutrientPerServing);
  const portions = Number(servings);
  const target = Number(targetAmount);
  if (!Number.isFinite(nutrient) || nutrient <= 0) throw new Error('O nutriente por porção precisa ser positivo e conhecido.');
  if (!Number.isFinite(portions) || portions <= 0) throw new Error('O número de porções da receita precisa ser positivo.');
  if (!Number.isFinite(target) || target <= 0) throw new Error('A quantidade-alvo precisa ser positiva.');
  const servingsNeeded = target / nutrient;
  const multiplier = servingsNeeded / portions;
  return {
    servingsNeeded,
    multiplier,
    scaledMassG: totalMassG !== null && totalMassG !== undefined && totalMassG !== '' && Number.isFinite(Number(totalMassG)) ? Number(totalMassG) * multiplier : null,
    scaledVolumeMl: totalVolumeMl !== null && totalVolumeMl !== undefined && totalVolumeMl !== '' && Number.isFinite(Number(totalVolumeMl)) ? Number(totalVolumeMl) * multiplier : null,
    ingredientQuantities: ingredients.map(item => ({
      name: item.ingredient_name_snapshot || item.name || 'Ingrediente',
      quantity: Number.isFinite(Number(item.quantity)) && item.quantity !== null && item.quantity !== '' ? Number(item.quantity) * multiplier : null,
      unit: item.unit || '',
      raw_quantity: item.raw_quantity || ''
    }))
  };
}
