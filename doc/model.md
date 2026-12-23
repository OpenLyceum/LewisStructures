# Lewis Structures — Model

The chemistry behind Lewis Structures: how electrons are counted, which structures are valid,
how they are ranked, and how shapes follow. Code lives in `src/common/model/`; architecture and
design rationale are in [implementation-notes.md](implementation-notes.md).

## Overview

Students draw Lewis structures atom by atom: place atoms, drag bonds (single to triple), add
lone pairs and unpaired electrons, and set the overall charge. A live checklist tracks the
valence-electron budget, each atom's octet status and formal charge, and **Check** compares the
finished drawing with the structures the sim derives itself. A complete structure also gets its
VSEPR shape in a small rotatable 3D model.

- **Build**: draw one of the 52 catalog species (chosen by category: simple molecules, multiple
  bonds, ions, resonance, expanded octets, incomplete octets, radicals), or free-build anything
  with a charge from −3 to +3.
- **Resonance**: the resonance species plus sulfate, phosphate, perchlorate and NO₂. Step through
  the forms with curved arrows, view the hybrid (average bond orders and formal charges), or
  complete a skeleton and check it against the forms.
- **Challenge**: three levels (1: single bonds and simple ions; 2: multiple bonds and resonance;
  3: expanded and incomplete octets, odd-electron species), five species per round drawn from
  scratch. Each problem is worth 4 points; each of the five hints (electron total, central atom,
  skeleton, where the multiple bonds or unusual octets are, the answer) costs one, and revealing
  the answer scores nothing.

## Electron bookkeeping (`analyzeStructure.ts`)

For a drawing with charge *q*:

- valence total = Σ valence electrons of the atoms − *q*
- placed = 2 · Σ bond order + 2 · lone pairs + unpaired electrons
- formal charge of an atom = valence − nonbonding electrons − Σ bond order at the atom

Σ formal charge = Σ valence − placed, so the formal charges add up to the charge exactly when
every electron is placed. The checklist still shows that sum, because seeing it is the point.

Each atom gets an `OctetStatus` from the electrons around it (shared pairs count fully):

| Status | When | Satisfies the rules |
|---|---|---|
| DUET | H with 2 | yes |
| OCTET | 8 | yes |
| INCOMPLETE_ALLOWED | Be with 4; B or Al with 6 | yes |
| EXPANDED | more than 8, period ≥ 3, group ≥ 14, at least two bonds, at most 14 | yes |
| RADICAL | an odd count: 7 (or 9, 11, 13 for an expanded atom) | yes, if the total is odd |
| SHORT | fewer than allowed | no |
| OVER | more than allowed | no |

A drawing is complete when it is connected, every electron is placed, every atom is satisfied,
and it has exactly one unpaired electron if the total is odd and none if it is even.

## Generating the answers (`generateStructures.ts`)

The catalog (`SpeciesCatalog.ts`, 52 species) stores only skeletons: which atom is bonded to
which, with 2D positions for drawing. Every answer is derived:

1. Enumerate bond orders 1–3 on the skeleton's edges, within each atom's bond limit (H 1; an
   octet 4; an expandable atom 7) and the electron total.
2. Give each atom a nonbonding count that brings it to an allowed total: 2 for H, 8, Be 4 or
   B/Al 6, or 10–14 for an expandable atom with two or more bonds. With an odd total, one atom
   holds one fewer: the least electronegative non-hydrogen atom that has room (NO, NO₂ and ClO₂
   put it on N, N and Cl; CH₃O on O).
3. Keep the assignments that use exactly the electron total.
4. Rank: Σ|FC|, then ΣFC² (so N=N=N beats N≡N–N in azide, which has the same Σ|FC| but a −2),
   then ΣFC·χ with Pauling electronegativities (negative charge on the more electronegative atom:
   SCN⁻ on N, OCN⁻ on O), then the fewest electrons past an octet (S₈ keeps single bonds).

Structures that tie on the whole key are equivalent resonance forms (three for NO₃⁻ and CO₃²⁻,
two for O₃ and benzene). Results are grouped as:

- **best**: the minimum under the policy;
- **alternatives**: also correct under ACCEPT_BOTH (the octet forms when the best set expands);
- **acceptable**: the same Σ|FC| and ΣFC² as the best, but charge on a less electronegative atom;
- **expanded**: more electrons past an octet than the best, without need. Under OCTET_FIRST these
  often have smaller formal charges than the best, so the feedback never blames their charges;
- **minor**: other valid structures within two units of Σ|FC|.

A ring of expandable atoms (S₈) has millions of valid structures, so the search for the best ones
abandons a branch as soon as its finished atoms rank below the best found. Each search also stops
after a million steps or 5000 structures. If that cuts the search for the best structures short,
Check and Show answer say the drawing is too large rather than risk a wrong verdict; if it only
shortens the list of lesser forms, the verdict is unaffected, because Check ranks a drawing by its
own formal charges and octets.

### Expanded octets (`OctetPolicy.ts`)

Textbooks disagree on ions such as SO₄²⁻, PO₄³⁻, ClO₄⁻, SO₂ and SO₃. OpenStax Chemistry 2e
(§7.4) chooses the structure with the smallest formal charges, which expands sulfur's octet
(two S=O in sulfate). The modern octet view keeps four S–O bonds and accepts larger formal
charges, citing the weak d-orbital participation found by calculations. The preference:

| Policy | Best | Also correct |
|---|---|---|
| ACCEPT_BOTH (default) | smallest formal charges | the octet form |
| OCTET_FIRST | fewest electrons past eight, then smallest formal charges | — |
| MINIMIZE_FORMAL_CHARGE | smallest formal charges | — |

The policy is set in Preferences, or from the URL with
`?octetPolicy=acceptBoth|octetFirst|minimizeFormalCharge`.

Where expansion is unavoidable (SF₆, PCl₅, XeF₄, XeF₂, I₃⁻, SF₄, ClF₃) every policy agrees.
Incomplete octets are never forced to an octet: BF₃ keeps boron at six because B=F would put
+1 on fluorine.

### Checking a drawing (`checkStructure.ts`, `moleculeGraph.ts`)

Drawings are compared by graph isomorphism (colour refinement, then backtracking), so atom order
and position never matter. Check reports the first problem in order: wrong atoms, an incomplete
drawing, a different skeleton, an odd electron on the wrong atom, then where the finished structure ranks. Free build compares a
drawing with the best structures on its own skeleton. In the Challenge a correct answer is a best
structure or a policy alternative.

## Resonance (`resonance.ts`)

- **Curved arrows** between two forms on the same skeleton: each one-unit change of a bond order
  or lone-pair count is one electron pair. A new bond pair comes from a lone pair on one of its
  atoms, or slides over from a neighbouring bond (benzene); a lost bond pair becomes a lone pair
  on one of its atoms.
- **Hybrid**: the average bond order and formal charge over the equivalent best forms (NO₃⁻:
  N–O 4/3, O −2/3).
- **Gallery**: every best form, then up to two alternatives, acceptable and minor forms each,
  without symmetry copies; at most nine.
- **Draw one** reports an equivalent gallery form. Symmetry-related drawings can match the same
  representative, so the feedback describes equivalence rather than identifying a unique card.

## VSEPR (`vsepr.ts`)

Each atom bonded to two or more others is a centre. Its domains are its bonded neighbours (a
multiple bond counts once), its lone pairs, and one for an unpaired electron, so NO₂ comes out
bent. The steric number gives the electron geometry and the lone-pair count the molecular shape
(AXₙEₘ). Lone pairs sit equatorial in a trigonal bipyramid (seesaw, T-shaped, linear) and trans in
an octahedron (square planar). Angles are given as the ideal value, or "a little under" it when
lone pairs squeeze them. One unpaired electron repels less than a pair, so where it is the only
nonbonding domain the angle is given as "more than" the ideal (NO₂ 134°, against 115° in NO₂⁻).

## Simplifications and assumptions

- **Fixed skeletons.** The catalog fixes which atom bonds to which; the sim ranks electron
  arrangements on that skeleton but never decides connectivity (free build ranks the student's own
  skeleton).
- **Formal-charge ranking only.** "Best" means smallest formal charges with the electronegativity
  tie-break, plus the octet policy. There is no quantum-chemical weighting of resonance
  contributors, so "minor" means "valid, with larger formal charges", not a computed population.
- **Main-group bookkeeping.** Expansion is allowed only for period ≥ 3 atoms in groups 14–18 with
  at least two bonds, up to 14 electrons; incomplete octets only for Be (4) and B or Al (6).
  Transition metals, three-centre bonds and dative-bond notation are out of scope.
- **VSEPR geometry is idealized.** Angles are the ideal polyhedral values, qualified as "a little
  under" when lone pairs compress them; no bond lengths or measured angles are computed, and the
  3D ball sizes only roughly follow covalent radii.

## References

- OpenStax, *Chemistry 2e*, §7.3–7.6 (Lewis symbols and structures, formal charge, resonance,
  VSEPR); the tests check the generated structures against its examples.
- Pauling electronegativities: CRC Handbook of Chemistry and Physics (the values PeriodicTrends
  uses).
- Covalent radii (for ball sizes in the 3D view): B. Cordero et al., “Covalent radii
  revisited,” *Dalton Trans.* (2008) 2832–2838.
