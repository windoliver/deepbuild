; two 20 mm squares, the second after an extruder reset, then a rapid in inches
G21 ; millimetres
G90
M82
M104 S205
G92 E0
G0 X0 Y0 Z0.2 F3000
G1 X20 Y0 E1 F1200
G1 X20 Y20 E2
G1 X0 Y20 E3
G1 X0 Y0 E4
G92 E0
G0 Z0.4
G1 X20 Y0 E1
G1 X20 Y20 E2
G1 X0 Y20 E3
G1 X0 Y0 E4
G20
G91
G0 X0.5
M107
