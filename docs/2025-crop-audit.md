# 2025 m3/m4 figure audit: the map is the unchecked step

45 crops were attached to 45 rows on 20 Dec. **The md5 check proved each file is the file the map names. It proved nothing about which question the map names** - and that is where the errors are.

**Audit rule:** open the crop beside the row's stem and ask one question - *does this drawing show what this question describes, complete enough to answer it?* A page carrying two questions is one way the map goes wrong. The other, and the more common one, is a crop box taken too tight: the drawing is the right drawing, and the numbers or labels the question turns on are outside the cut.

**Result: 6 of 45 wrong (13.3%).** Every one of the 45 was opened beside its stem. Wrong means the crop cannot answer its own question; a student served that row answers a question they were not asked, or cannot answer at all.

## Verdicts

| row | page | verdict | note |
| --- | --- | --- | --- |
| m3 q2 | 2 | correct | three conductors l/2l/3l against 3V/V/2V |
| m3 q3 | 3 | correct | 40/60/80/10 ohm network |
| m3 q4 | 4 | correct | four loop options with 30V/6V/6 ohm/r=2 |
| m3 q5 | 5 | **wrong** | crop is a mutual-induction figure (V_B = V, 2V, V), not the flux-density-at-P figure the stem asks for. Detached; row held `needs_figure` |
| m3 q6 | 6 | correct | two solenoids on iron cores, S1/S2, batteries |
| m3 q7 | 7 | correct | solenoid N=8, loop 1cm 2A, straight wire 2cm at X |
| m3 q8 | 8 | correct | matches its stem |
| m3 q9 | 9 | **wrong** | stem names no figure; crop is the upper strip of q10's voltmeter options, cut above the A/B/C labels. Detached; `needs_figure` false, back to published_third_party |
| m3 q10 | 9 | correct | three voltmeter options A/B/C with Rg and Rm |
| m3 q11 | 10 | correct | solid and slotted copper tubes |
| m3 q12 | 12 | correct | matches its stem |
| m3 q13 | 13 | correct | matches its stem |
| m3 q14 | 14 | correct | matches its stem |
| m3 q16 | 16 | correct | matches its stem |
| m3 q17 | 16 | **wrong** | transformer Pw_p against Pw_s graph: the line runs to the top edge and the y-axis value the slope needs is above the cut. Only the x tick 300 is (partly) visible, so the efficiency cannot be read. Detached; row held `needs_figure` |
| m3 q18 | 18 | correct | hot-wire ammeter with the dI1-dI4 scale and the 0/X/Y/Z arc |
| m3 q19 | 19 | correct | matches its stem |
| m3 q20 | 20 | correct | matches its stem |
| m3 q21 | 21 | correct | matches its stem |
| m3 q23 | 21 | **suspect** | radiation-intensity options: two graphs with X/Y/Z curves present, option letters not visible and the top edge cuts the (X) peak. Kept, not detached - see the note below |
| m3 q24 | 22 | correct | energy levels -E, -4/3E, -2E, -3E |
| m3 q25 | 23 | correct | X-ray spectrum with the characteristic peaks |
| m3 q26 | 25 | **wrong** | crop is the lamp-between-two-screens figure that belongs to q27; the stem is He-Ne laser mirror reflectivity. Detached; row held `needs_figure` |
| m3 q27 | 25 | correct | lamp between screens A and B - the figure q26 was given |
| m3 q29 | 26 | correct | given gate chain (A-NOT, B and C-AND, both into AND, out D) plus four complete switch options. Left edge clips the input side of the given circuit; the stem states the chain in words, so it stays answerable |
| m3 q30 | 27 | correct | diode circuit, 5 ohm / 2 ohm, ammeter, battery |
| m3 q31 | 28 | correct | matches its stem |
| m3 q32 | 29 | correct | two semiconductor blocks A at T1, B at T2 |
| m3 q33 | 30 | correct | 12V source with r, 10 ohm, S2, voltmeter; right edge clips the outer loop |
| m3 q34 | 31 | **wrong** | circuit with Rx and Ry, but neither voltmeter V1 nor V2 is inside the crop, and the question is the ratio of their readings. Detached; row held `needs_figure` |
| m3 q35 | 32 | correct | four wire-in-field options (1)-(4) |
| m3 q36 | 33 | correct | two insulated solenoids on iron cores with V_B1 and V_B2 |
| m3 q37 | 34 | correct | coil between the N and S poles, quarter-turn options |
| m3 q38 | 35 | **wrong** | the lamp the question asks about is cut off at the right edge; the crop shows the rheostats, the switch and the battery only. Detached; row held `needs_figure` |
| m3 q40 | 37 | correct | four coils in two parallel branches with V = 31.4V; L1/L2 labels sit above the cut, the arrangement is legible |
| m3 q41 | 39 | correct | four AC circuits A1-A4 with their R, L, C values |
| m3 q43 | 41 | correct | levels E1, E2, E3 = 0 and the 387.5 nm / (S) / 1033.3 nm transition diagram |
| m3 q44 | 42 | correct | solenoid with the single circular loop centred on m |
| m4 q3 | 2 | correct | resistor options 4/8/12 ohm (option letters in frame) |
| m4 q5 | 3 | correct | long wire with current direction, point Z at 3 |
| m4 q6 | 4 | correct | four iron-filing field patterns |
| m4 q7 | 5 | correct | arc, 20 degrees, centre M, current arrow |
| m4 q16 | 9 | correct | transformer option table (type, secondary voltage) |
| m4 q22 | 12 | correct | two-column option table (photon momentum, scattered wavelength) |
| m4 q26 | 15 | plausible | discharge tube with high DC voltage; matches a He-Ne laser question but a tube figure could serve a neighbour - keep the flag |

**37 correct, 6 wrong, 1 suspect, 1 plausible** (the last is m4 q26, counted as plausible rather than correct).

## What the errors look like

Two mechanisms, and the tight box is the bigger one.

- **A crop box too tight for the numbers or parts the question turns on** - q9, q17, q34, q38: four of the six. The drawing is the right drawing and the question cannot be answered from it. q17 loses the y-axis value, q34 loses both voltmeters, q38 loses the lamp itself, q9 loses the A/B/C labels that name the options.
- **A crop of the neighbouring question on the same page** - q5, q26: two of the six. Both are held rows whose stems do need a figure, and both were given the drawing of the question below them (q26 got q27's lamp-between-screens figure).

The first mechanism is mechanical and it is the one that scales: a box anchored on a text strip rather than on the drawing's extent. The audit cannot be replaced by a check on the box - only looking at the crop beside the stem finds it.

## m3 q23, kept but not cleared

The two option graphs in the crop are the right graphs for the question (intensity against frequency, T_X > T_Y > T_Z). What the crop does not show is which option letter each graph is, and the top edge cuts the (X) peak. If the page's options are laid out two per row, the crop carries two of four. It is recorded as suspect rather than detached: the row is not cleared for serving until someone opens the page and confirms the option labels are inside the cut.

## Consequence for the rest of the bank

The same cut method produced the 2026 batches and the Emtehan batch. A 13.3% error rate here means the same audit is owed on those before their figures can be trusted - and the existence check does not see any of this, because in every one of the six the file exists and is the file the map names.
