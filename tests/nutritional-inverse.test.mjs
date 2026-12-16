import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateRecipeScale } from '../painel/assets/js/laboratorio-nutricional-calculations.js';

test('dimensiona porções, lote, massa e quantidades dos ingredientes proporcionalmente', () => {
  const result = calculateRecipeScale({
    nutrientPerServing: 10,
    servings: 4,
    targetAmount: 20,
    totalMassG: 400,
    totalVolumeMl: 350,
    ingredients: [
      { name: 'Bebida de soja', quantity: 200, unit: 'ml' },
      { name: 'Proteína vegetal', quantity: 40, unit: 'g' }
    ]
  });
  assert.equal(result.servingsNeeded, 2);
  assert.equal(result.multiplier, 0.5);
  assert.equal(result.scaledMassG, 200);
  assert.equal(result.scaledVolumeMl, 175);
  assert.deepEqual(result.ingredientQuantities.map(x => x.quantity), [100, 20]);
});

test('não inventa quantidade de ingrediente quando a receita contém faixa/texto livre', () => {
  const result = calculateRecipeScale({
    nutrientPerServing: 8,
    servings: 2,
    targetAmount: 4,
    ingredients: [{ name: 'Psyllium', quantity: null, unit: '', raw_quantity: '2 a 3 g' }]
  });
  assert.equal(result.ingredientQuantities[0].quantity, null);
  assert.equal(result.ingredientQuantities[0].raw_quantity, '2 a 3 g');
});

test('rejeita nutrientes, porções ou metas inválidas', () => {
  assert.throws(() => calculateRecipeScale({ nutrientPerServing: 0, servings: 1, targetAmount: 10 }), /positivo/);
  assert.throws(() => calculateRecipeScale({ nutrientPerServing: 10, servings: 0, targetAmount: 10 }), /porções/);
  assert.throws(() => calculateRecipeScale({ nutrientPerServing: 10, servings: 1, targetAmount: 0 }), /alvo/);
});
