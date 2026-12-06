# Emission conversion - unit check only (NOT a proposal)

Status: NOT_READY. NCV, fuel consumption and the allocation rule are missing, so no value is computed and nothing may replace BASE emissions.

Per-litre intensity (dimensional check):

  e_L [kgCO2e/L] = rho [kg/L] x NCV [MJ/kg] x 1e-6 [TJ/MJ] x ( EF_CO2 + EF_CH4 x GWP_CH4 + EF_N2O x GWP_N2O ) [kg/TJ]

  kg/L x MJ/kg = MJ/L ; x 1e-6 = TJ/L ; x kg/TJ = kg/L  -> unit-consistent.

Per container: E = e_L x (L per km) x km / (containers or TEU carried, per the allocation rule).

Missing inputs: NCV (E5), consumption (E8, E9), allocation (E10), CH4 road factor row (E2), fossil CH4 GWP (E7).
