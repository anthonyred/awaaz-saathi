import generalMedicine from './general_medicine.json' with { type: 'json' };
import ent from './ent.json' with { type: 'json' };
import paediatrics from './paediatrics.json' with { type: 'json' };
import orthopedics from './orthopedics.json' with { type: 'json' };

export const adviceByDepartment = Object.freeze({
  general_medicine: generalMedicine,
  ent,
  paediatrics,
  orthopedics,
});
