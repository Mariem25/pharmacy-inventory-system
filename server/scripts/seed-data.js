// Fixed data used by generate-seed.js: the catalogue, the demo batches, the
// staff, names for fictional customers and the texts of reviews and meetings.
// Medicine names and dosages are real; every person, address, phone number
// and email is invented. Prices are plausible TND amounts.

export const CATEGORIES = [
  [1, 'Pain relief and fever'],
  [2, 'Cold and allergy'],
  [3, 'Digestive health'],
  [4, 'Vitamins and supplements'],
  [5, 'Skin care'],
  [6, 'Antibiotics'],
  [7, 'Heart and blood pressure'],
  [8, 'Chronic care'],
];

export const SUPPLIERS = [
  [1, 'Carthage Pharma Distribution', '+216 71 000 101', 'orders@carthage-pharma.example', '12 Rue des Entrepreneurs, Charguia 2, Tunis'],
  [2, 'Sahel Médical Grossiste', '+216 73 000 202', 'commandes@sahel-medical.example', 'Zone Industrielle Sidi Abdelhamid, Sousse'],
  [3, 'Cap Bon Santé', '+216 72 000 303', 'contact@capbon-sante.example', '8 Avenue Habib Thameur, Nabeul'],
  [4, 'Medina Pharma Services', '+216 71 000 404', 'ventes@medina-pharma.example', '45 Rue de Russie, Tunis'],
  [5, 'Sfax Distribution Médicale', '+216 74 000 505', 'contact@sfax-distrib.example', 'Route de Gremda km 4, Sfax'],
  [6, 'Bizerte Santé Grossiste', '+216 72 000 606', 'commandes@bizerte-sante.example', '10 Avenue de la République, Bizerte'],
  [7, 'Djerba Med Supply', '+216 75 000 707', 'orders@djerba-med.example', 'Zone Touristique, Houmt Souk, Djerba'],
  [8, 'Kairouan Pharma', '+216 77 000 808', 'contact@kairouan-pharma.example', '22 Avenue Ibn Al Jazzar, Kairouan'],
  [9, 'Monastir Médical', '+216 73 000 909', 'ventes@monastir-medical.example', '3 Rue de l\'Aéroport, Monastir'],
];

// [name, active ingredient, dosage, form, category, price, Rx (1/0), description,
//  popularity (boxes per open day, roughly), season]
// season: cold | fever | allergy | sun | null (see seasonFactor in generate-seed.js)
// The first 30 are the original demo products (ids 1-30, photos in database/product-images).
export const PRODUCTS = [
  ['Doliprane', 'Paracetamol', '500 mg', 'Tablet, box of 16', 1, 2.15, 0, 'Relieves mild to moderate pain and lowers fever.', 5, 'fever'],
  ['Doliprane', 'Paracetamol', '1000 mg', 'Tablet, box of 8', 1, 2.85, 0, 'Relieves pain and lowers fever in adults.', 3.5, 'fever'],
  ['Efferalgan', 'Paracetamol', '500 mg', 'Effervescent tablet, box of 16', 1, 3.4, 0, 'Effervescent paracetamol for pain and fever.', 2, 'fever'],
  ['Advil', 'Ibuprofen', '200 mg', 'Coated tablet, box of 20', 1, 5.9, 0, 'Anti-inflammatory for pain, fever and period pain.', 1.6, null],
  ['Aspégic', 'Acetylsalicylic acid', '500 mg', 'Powder, 20 sachets', 1, 4.3, 0, 'Aspirin powder for pain and fever.', 0.8, 'fever'],
  ['Voltarène Emulgel', 'Diclofenac', '1 %', 'Gel, 50 g tube', 1, 8.75, 0, 'Anti-inflammatory gel for sprains and muscle pain.', 1, null],
  ['Zyrtec', 'Cetirizine', '10 mg', 'Tablet, box of 15', 2, 7.2, 0, 'Antihistamine for hay fever and hives.', 1, 'allergy'],
  ['Clarityne', 'Loratadine', '10 mg', 'Tablet, box of 15', 2, 8.1, 0, 'Non-drowsy antihistamine for allergy symptoms.', 0.8, 'allergy'],
  ['Rhinathiol', 'Carbocisteine', '5 %', 'Syrup, 125 ml', 2, 4.95, 0, 'Thins mucus in chesty coughs.', 1.2, 'cold'],
  ['Strepsils Honey and Lemon', 'Amylmetacresol, dichlorobenzyl alcohol', '0.6 mg / 1.2 mg', 'Lozenge, box of 24', 2, 6.5, 0, 'Lozenges for sore throat.', 1.4, 'cold'],
  ['Smecta', 'Diosmectite', '3 g', 'Powder, 30 sachets', 3, 6.8, 0, 'Treats acute diarrhoea and soothes stomach pain.', 1.1, null],
  ['Gaviscon', 'Sodium alginate, sodium bicarbonate', '500 mg / 267 mg per 10 ml', 'Oral suspension, 250 ml', 3, 9.4, 0, 'Relieves heartburn and acid reflux.', 0.9, null],
  ['Spasfon', 'Phloroglucinol', '80 mg', 'Coated tablet, box of 30', 3, 5.3, 0, 'Relieves stomach and intestinal cramps.', 1.3, null],
  ['Imodium', 'Loperamide', '2 mg', 'Capsule, box of 20', 3, 6.1, 0, 'Short-term treatment of acute diarrhoea.', 0.5, null],
  ['Vitamine C UPSA', 'Ascorbic acid', '1000 mg', 'Effervescent tablet, tube of 20', 4, 5.6, 0, 'Vitamin C for temporary tiredness.', 1.5, 'fever'],
  ['Magné B6', 'Magnesium, pyridoxine', '48 mg / 5 mg', 'Coated tablet, box of 50', 4, 9.9, 0, 'Magnesium and vitamin B6 supplement.', 0.8, null],
  ['Supradyn Energy', 'Multivitamins and minerals', '—', 'Effervescent tablet, tube of 30', 4, 18.5, 0, 'Daily multivitamin and mineral supplement.', 0.4, null],
  ['Bepanthen', 'Dexpanthenol', '5 %', 'Ointment, 30 g tube', 5, 9.2, 0, 'Protects and repairs irritated skin.', 0.6, null],
  ['Biafine', 'Trolamine', '0.67 %', 'Emulsion, 93 g tube', 5, 12.8, 0, 'For first-degree burns and sunburn.', 0.6, 'sun'],
  ['Bétadine', 'Povidone-iodine', '10 %', 'Skin solution, 125 ml', 5, 5.45, 0, 'Antiseptic for small wounds.', 0.7, null],
  ['Augmentin', 'Amoxicillin, clavulanic acid', '1 g / 125 mg', 'Coated tablet, box of 16', 6, 14.3, 1, 'Broad-spectrum antibiotic. Prescription only.', 1.1, 'cold'],
  ['Clamoxyl', 'Amoxicillin', '500 mg', 'Capsule, box of 12', 6, 6.7, 1, 'Penicillin antibiotic. Prescription only.', 0.9, 'cold'],
  ['Zithromax', 'Azithromycin', '250 mg', 'Coated tablet, box of 6', 6, 15.9, 1, 'Macrolide antibiotic. Prescription only.', 0.4, 'cold'],
  ['Amlor', 'Amlodipine', '5 mg', 'Capsule, box of 30', 7, 11.2, 1, 'Treats high blood pressure and angina. Prescription only.', 1, null],
  ['Coversyl', 'Perindopril', '5 mg', 'Tablet, box of 30', 7, 17.6, 1, 'Treats high blood pressure. Prescription only.', 0.7, null],
  ['Tahor', 'Atorvastatin', '20 mg', 'Coated tablet, box of 28', 7, 24.5, 1, 'Lowers cholesterol. Prescription only.', 0.6, null],
  ['Glucophage', 'Metformin', '850 mg', 'Coated tablet, box of 30', 8, 5.8, 1, 'Treats type 2 diabetes. Prescription only.', 1.3, null],
  ['Ventoline', 'Salbutamol', '100 µg / dose', 'Inhaler, 200 doses', 8, 7.3, 1, 'Relieves asthma attacks. Prescription only.', 0.6, 'allergy'],
  ['Inexium', 'Esomeprazole', '20 mg', 'Gastro-resistant tablet, box of 14', 3, 16.4, 1, 'Reduces stomach acid. Prescription only.', 0.6, null],
  ['Levothyrox', 'Levothyroxine', '50 µg', 'Tablet, box of 30', 8, 4.2, 1, 'Thyroid hormone replacement. Prescription only.', 0.8, null],
  // ---- added for the bigger demo database (ids 31 and up) ----
  ['Panadol', 'Paracetamol', '500 mg', 'Tablet, box of 24', 1, 3.2, 0, 'Paracetamol for headache, toothache and fever.', 1.8, 'fever'],
  ['Dafalgan', 'Paracetamol', '1 g', 'Tablet, box of 8', 1, 3.1, 0, 'Paracetamol 1 g for adults, for pain and fever.', 1.6, 'fever'],
  ['Nurofen', 'Ibuprofen', '400 mg', 'Coated tablet, box of 12', 1, 6.4, 0, 'Ibuprofen for headache, back pain and fever.', 1.1, null],
  ['Profenid', 'Ketoprofen', '100 mg', 'Tablet, box of 15', 1, 7.8, 1, 'Anti-inflammatory for joint and muscle pain. Prescription only.', 0.5, null],
  ['Ponstyl', 'Mefenamic acid', '250 mg', 'Capsule, box of 20', 1, 5.9, 0, 'Relieves period pain and mild pain.', 0.6, null],
  ['Topalgic', 'Tramadol', '50 mg', 'Capsule, box of 30', 1, 9.6, 1, 'Pain reliever for moderate to severe pain. Prescription only.', 0.3, null],
  ['Ixprim', 'Tramadol, paracetamol', '37.5 mg / 325 mg', 'Coated tablet, box of 20', 1, 11.4, 1, 'Combined pain reliever. Prescription only.', 0.3, null],
  ['Voltarène LP', 'Diclofenac', '75 mg', 'Prolonged-release tablet, box of 15', 1, 8.2, 1, 'Anti-inflammatory for rheumatic pain. Prescription only.', 0.4, null],
  ['Feldène Gel', 'Piroxicam', '0.5 %', 'Gel, 50 g tube', 1, 7.3, 0, 'Anti-inflammatory gel for joint and tendon pain.', 0.4, null],
  ['Aspirine UPSA', 'Acetylsalicylic acid', '1000 mg', 'Effervescent tablet, box of 20', 1, 4.7, 0, 'Effervescent aspirin for pain and fever.', 0.5, 'fever'],
  ['Actifed Rhume', 'Paracetamol, pseudoephedrine, triprolidine', '500 mg / 60 mg / 2.5 mg', 'Tablet, box of 20', 2, 7.9, 0, 'Relieves the symptoms of a common cold.', 1, 'cold'],
  ['Humex Rhume', 'Paracetamol, pseudoephedrine', '500 mg / 60 mg', 'Tablet and capsule, box of 16', 2, 8.4, 0, 'Day and night cold remedy.', 0.7, 'cold'],
  ['Fervex Adultes', 'Paracetamol, pheniramine, vitamin C', '500 mg / 25 mg / 200 mg', 'Powder, 8 sachets', 2, 7.6, 0, 'Hot drink for cold and flu symptoms.', 1.1, 'cold'],
  ['Toplexil', 'Oxomemazine, guaifenesin', '0.33 mg / 33.3 mg per ml', 'Syrup, 150 ml', 2, 6.9, 0, 'Syrup for dry, irritating coughs.', 0.9, 'cold'],
  ['Bronchokod', 'Carbocisteine', '5 %', 'Syrup, 125 ml', 2, 4.8, 0, 'Loosens mucus in chesty coughs.', 0.8, 'cold'],
  ['Mucomyst', 'Acetylcysteine', '200 mg', 'Powder, 18 sachets', 2, 6.2, 0, 'Thins thick mucus in the airways.', 0.6, 'cold'],
  ['Hexaspray', 'Biclotymol', '2.5 %', 'Throat spray, 30 g', 2, 7.4, 0, 'Spray for sore throat.', 0.5, 'cold'],
  ['Lysopaïne', 'Lysozyme, cetylpyridinium', '20 mg / 1.5 mg', 'Lozenge, box of 18', 2, 5.8, 0, 'Lozenges for sore throat and mouth.', 0.6, 'cold'],
  ['Aerius', 'Desloratadine', '5 mg', 'Coated tablet, box of 15', 2, 9.8, 0, 'Antihistamine for allergic rhinitis and hives.', 0.6, 'allergy'],
  ['Xyzall', 'Levocetirizine', '5 mg', 'Coated tablet, box of 15', 2, 9.2, 0, 'Antihistamine for seasonal allergies.', 0.5, 'allergy'],
  ['Telfast', 'Fexofenadine', '180 mg', 'Coated tablet, box of 15', 2, 12.5, 0, 'Non-drowsy antihistamine for hay fever.', 0.3, 'allergy'],
  ['Nasonex', 'Mometasone', '50 µg / dose', 'Nasal spray, 140 doses', 2, 18.9, 1, 'Corticosteroid nasal spray for allergic rhinitis. Prescription only.', 0.3, 'allergy'],
  ['Rhinofluimucil', 'Acetylcysteine, tuaminoheptane', '1 % / 0.5 %', 'Nasal spray, 10 ml', 2, 6.7, 0, 'Clears a blocked nose with thick mucus.', 0.5, 'cold'],
  ['Stérimar', 'Sea water', '—', 'Nasal spray, 100 ml', 2, 11.3, 0, 'Sea-water spray to rinse the nose.', 0.6, 'cold'],
  ['Vicks VapoRub', 'Camphor, menthol, eucalyptus oil', '—', 'Ointment, 50 g jar', 2, 8.9, 0, 'Chest rub for blocked nose and cough.', 0.6, 'cold'],
  ['Otrivine', 'Xylometazoline', '0.1 %', 'Nasal spray, 10 ml', 2, 5.6, 0, 'Decongestant nasal spray, for a few days only.', 0.6, 'cold'],
  ['Motilium', 'Domperidone', '10 mg', 'Coated tablet, box of 40', 3, 6.3, 1, 'Relieves nausea and vomiting. Prescription only.', 0.5, null],
  ['Débridat', 'Trimebutine', '100 mg', 'Tablet, box of 30', 3, 6.9, 0, 'Relieves bloating and intestinal pain.', 0.6, null],
  ['Mopral', 'Omeprazole', '20 mg', 'Gastro-resistant capsule, box of 14', 3, 12.8, 1, 'Reduces stomach acid. Prescription only.', 0.5, null],
  ['Ogast', 'Lansoprazole', '30 mg', 'Gastro-resistant capsule, box of 14', 3, 13.6, 1, 'Treats ulcers and reflux. Prescription only.', 0.3, null],
  ['Maalox', 'Aluminium hydroxide, magnesium hydroxide', '400 mg / 400 mg', 'Chewable tablet, box of 40', 3, 6.1, 0, 'Relieves heartburn and stomach acidity.', 0.6, null],
  ['Rennie', 'Calcium carbonate, magnesium carbonate', '680 mg / 80 mg', 'Chewable tablet, box of 48', 3, 7.2, 0, 'Quick relief of heartburn.', 0.5, null],
  ['Duphalac', 'Lactulose', '10 g / 15 ml', 'Oral solution, 200 ml', 3, 7.8, 0, 'Treats constipation.', 0.5, null],
  ['Forlax', 'Macrogol 4000', '10 g', 'Powder, 20 sachets', 3, 9.4, 0, 'Gentle treatment of constipation.', 0.4, null],
  ['Ultra-Levure', 'Saccharomyces boulardii', '200 mg', 'Capsule, box of 10', 3, 9.9, 0, 'Probiotic for diarrhoea, also with antibiotics.', 0.6, null],
  ['Carbosylane', 'Activated charcoal, simeticone', '140 mg / 45 mg', 'Capsule, box of 48', 3, 8.3, 0, 'Relieves bloating and wind.', 0.3, null],
  ['Vogalène', 'Metopimazine', '15 mg', 'Capsule, box of 20', 3, 5.9, 1, 'Relieves nausea and vomiting. Prescription only.', 0.3, null],
  ['Primpéran', 'Metoclopramide', '10 mg', 'Tablet, box of 40', 3, 3.6, 1, 'Treats nausea and vomiting. Prescription only.', 0.3, null],
  ['Tiorfan', 'Racecadotril', '100 mg', 'Capsule, box of 20', 3, 10.2, 0, 'Treats acute diarrhoea in adults.', 0.4, null],
  ['Bion 3 Adulte', 'Probiotics, vitamins and minerals', '—', 'Tablet, box of 30', 4, 24.9, 0, 'Daily probiotic with vitamins and minerals.', 0.2, null],
  ['Berocca', 'B vitamins, vitamin C, magnesium, zinc', '—', 'Effervescent tablet, tube of 30', 4, 22.4, 0, 'Vitamins for tiredness and stress.', 0.3, 'fever'],
  ['Tardyféron', 'Ferrous sulfate', '80 mg', 'Prolonged-release tablet, box of 30', 4, 6.8, 0, 'Iron supplement for iron deficiency.', 0.6, null],
  ['Spéciafoldine', 'Folic acid', '5 mg', 'Tablet, box of 20', 4, 2.9, 0, 'Folic acid supplement, for example in pregnancy.', 0.5, null],
  ['Uvedose', 'Cholecalciferol (vitamin D3)', '100 000 IU', 'Oral solution, 1 ampoule', 4, 3.9, 0, 'Vitamin D3 in a single dose.', 0.6, null],
  ['Zymad', 'Cholecalciferol (vitamin D3)', '10 000 IU / ml', 'Oral drops, 10 ml', 4, 6.2, 0, 'Vitamin D3 drops for children and adults.', 0.4, null],
  ['Mag 2', 'Magnesium pidolate', '100 mg', 'Tablet, box of 60', 4, 8.4, 0, 'Magnesium supplement for tiredness.', 0.4, null],
  ['Oméga 3 Fish Oil', 'Omega-3 fatty acids', '1000 mg', 'Capsule, box of 60', 4, 21, 0, 'Omega-3 food supplement.', 0.2, null],
  ['Cacit D3', 'Calcium, cholecalciferol', '1000 mg / 880 IU', 'Effervescent granules, 30 sachets', 4, 9.6, 0, 'Calcium and vitamin D for bones.', 0.4, null],
  ['Ginseng', 'Panax ginseng root', '350 mg', 'Capsule, box of 45', 4, 19.5, 0, 'Herbal supplement for tiredness.', 0.15, null],
  ['Bévitine', 'Thiamine (vitamin B1)', '250 mg', 'Tablet, box of 20', 4, 4.2, 0, 'Vitamin B1 supplement.', 0.3, null],
  ['Effizinc', 'Zinc gluconate', '15 mg', 'Capsule, box of 30', 4, 12.3, 0, 'Zinc supplement for skin and immunity.', 0.2, 'fever'],
  ['Cicalfate', 'Copper and zinc sulfates', '—', 'Repairing cream, 40 ml', 5, 16.8, 0, 'Repairing cream for irritated skin.', 0.4, null],
  ['Fucidine', 'Fusidic acid', '2 %', 'Cream, 15 g tube', 5, 7.9, 1, 'Antibiotic cream for skin infections. Prescription only.', 0.4, null],
  ['Diprosone', 'Betamethasone', '0.05 %', 'Cream, 30 g tube', 5, 6.4, 1, 'Corticosteroid cream for eczema. Prescription only.', 0.3, null],
  ['Pévaryl', 'Econazole', '1 %', 'Cream, 30 g tube', 5, 8.2, 0, 'Antifungal cream for skin fungal infections.', 0.4, 'sun'],
  ['Mycoster', 'Ciclopirox', '1 %', 'Cream, 30 g tube', 5, 9.7, 0, 'Antifungal cream for athlete\'s foot.', 0.2, 'sun'],
  ['Dexeryl', 'Glycerol, paraffin', '—', 'Cream, 250 g', 5, 14.9, 0, 'Moisturising cream for very dry skin.', 0.4, null],
  ['Éosine Aqueuse', 'Eosin', '2 %', 'Skin solution, 10 single doses of 2 ml', 5, 4.3, 0, 'Drying antiseptic for small wounds.', 0.4, null],
  ['Hexomédine', 'Hexamidine', '0.1 %', 'Skin solution, 250 ml', 5, 7.7, 0, 'Antiseptic for small wounds and skin infections.', 0.3, null],
  ['Avène Very High Protection', 'Mineral and organic sun filters', 'SPF 50+', 'Sun cream, 50 ml', 5, 39, 0, 'Very high sun protection for sensitive skin.', 0.3, 'sun'],
  ['Uriage Bariéderm', 'Poly-2a, zinc', '—', 'Cream, 75 ml', 5, 24.5, 0, 'Barrier cream for cracked hands.', 0.15, null],
  ['Zovirax', 'Aciclovir', '5 %', 'Cream, 2 g tube', 5, 9.3, 0, 'Treats cold sores.', 0.4, 'sun'],
  ['Orelox', 'Cefpodoxime', '100 mg', 'Coated tablet, box of 10', 6, 16.9, 1, 'Cephalosporin antibiotic. Prescription only.', 0.4, 'cold'],
  ['Oflocet', 'Ofloxacin', '200 mg', 'Coated tablet, box of 10', 6, 14.2, 1, 'Quinolone antibiotic. Prescription only.', 0.3, null],
  ['Ciflox', 'Ciprofloxacin', '500 mg', 'Coated tablet, box of 10', 6, 13.8, 1, 'Quinolone antibiotic. Prescription only.', 0.4, null],
  ['Flagyl', 'Metronidazole', '500 mg', 'Coated tablet, box of 20', 6, 5.2, 1, 'Antibiotic and antiparasitic. Prescription only.', 0.4, null],
  ['Bactrim Forte', 'Sulfamethoxazole, trimethoprim', '800 mg / 160 mg', 'Tablet, box of 10', 6, 4.6, 1, 'Antibiotic for urinary infections. Prescription only.', 0.3, null],
  ['Pyostacine', 'Pristinamycin', '500 mg', 'Coated tablet, box of 16', 6, 19.8, 1, 'Antibiotic for skin and chest infections. Prescription only.', 0.2, 'cold'],
  ['Rulid', 'Roxithromycin', '150 mg', 'Coated tablet, box of 10', 6, 12.6, 1, 'Macrolide antibiotic. Prescription only.', 0.3, 'cold'],
  ['Monuril', 'Fosfomycin', '3 g', 'Granules, 1 sachet', 6, 9.9, 1, 'Single-dose treatment of cystitis. Prescription only.', 0.3, null],
  ['Doxy', 'Doxycycline', '100 mg', 'Tablet, box of 15', 6, 7.4, 1, 'Tetracycline antibiotic. Prescription only.', 0.2, null],
  ['Zinnat', 'Cefuroxime', '500 mg', 'Coated tablet, box of 10', 6, 18.4, 1, 'Cephalosporin antibiotic. Prescription only.', 0.2, 'cold'],
  ['Kardégic', 'Acetylsalicylic acid', '75 mg', 'Powder, 30 sachets', 7, 4.9, 1, 'Prevents blood clots after a heart attack. Prescription only.', 0.8, null],
  ['Plavix', 'Clopidogrel', '75 mg', 'Coated tablet, box of 28', 7, 32.5, 1, 'Prevents blood clots. Prescription only.', 0.3, null],
  ['Aprovel', 'Irbesartan', '150 mg', 'Tablet, box of 28', 7, 21.7, 1, 'Treats high blood pressure. Prescription only.', 0.4, null],
  ['Cozaar', 'Losartan', '50 mg', 'Coated tablet, box of 28', 7, 19.8, 1, 'Treats high blood pressure. Prescription only.', 0.3, null],
  ['Ténormine', 'Atenolol', '50 mg', 'Coated tablet, box of 30', 7, 6.3, 1, 'Beta-blocker for blood pressure and angina. Prescription only.', 0.4, null],
  ['Lasilix', 'Furosemide', '40 mg', 'Tablet, box of 30', 7, 3.4, 1, 'Diuretic for oedema and blood pressure. Prescription only.', 0.4, null],
  ['Crestor', 'Rosuvastatin', '10 mg', 'Coated tablet, box of 28', 7, 27.9, 1, 'Lowers cholesterol. Prescription only.', 0.4, null],
  ['Zocor', 'Simvastatin', '20 mg', 'Coated tablet, box of 28', 7, 16.2, 1, 'Lowers cholesterol. Prescription only.', 0.2, null],
  ['Détensiel', 'Bisoprolol', '10 mg', 'Coated tablet, box of 30', 7, 11.8, 1, 'Beta-blocker for blood pressure. Prescription only.', 0.3, null],
  ['Eliquis', 'Apixaban', '5 mg', 'Coated tablet, box of 60', 7, 89, 1, 'Anticoagulant. Prescription only.', 0.1, null],
  ['Triatec', 'Ramipril', '5 mg', 'Tablet, box of 30', 7, 14.7, 1, 'Treats high blood pressure and heart failure. Prescription only.', 0.3, null],
  ['Amarel', 'Glimepiride', '2 mg', 'Tablet, box of 30', 8, 9.8, 1, 'Treats type 2 diabetes. Prescription only.', 0.5, null],
  ['Januvia', 'Sitagliptin', '100 mg', 'Coated tablet, box of 28', 8, 58, 1, 'Treats type 2 diabetes. Prescription only.', 0.15, null],
  ['Lantus SoloStar', 'Insulin glargine', '100 U / ml', 'Pre-filled pen, box of 5', 8, 72, 1, 'Long-acting insulin. Prescription only.', 0.2, null],
  ['Seretide Diskus', 'Salmeterol, fluticasone', '50 µg / 250 µg', 'Inhalation powder, 60 doses', 8, 48.6, 1, 'Long-term asthma treatment. Prescription only.', 0.2, 'allergy'],
  ['Singulair', 'Montelukast', '10 mg', 'Coated tablet, box of 28', 8, 29.4, 1, 'Prevents asthma attacks. Prescription only.', 0.2, 'allergy'],
  ['Lyrica', 'Pregabalin', '75 mg', 'Capsule, box of 56', 8, 38.5, 1, 'Treats nerve pain. Prescription only.', 0.15, null],
  ['Deroxat', 'Paroxetine', '20 mg', 'Coated tablet, box of 14', 8, 13.9, 1, 'Antidepressant. Prescription only.', 0.3, null],
  ['Xanax', 'Alprazolam', '0.25 mg', 'Tablet, box of 30', 8, 4.8, 1, 'Short-term treatment of anxiety. Prescription only.', 0.3, null],
  ['Stilnox', 'Zolpidem', '10 mg', 'Coated tablet, box of 14', 8, 6.9, 1, 'Short-term treatment of insomnia. Prescription only.', 0.2, null],
  ['Zyloric', 'Allopurinol', '100 mg', 'Tablet, box of 28', 8, 4.4, 1, 'Prevents gout attacks. Prescription only.', 0.3, null],
  ['Néo-Mercazole', 'Carbimazole', '5 mg', 'Tablet, box of 100', 8, 7.3, 1, 'Treats an overactive thyroid. Prescription only.', 0.1, null],
];

// The original demo batches (ids 1-64). Their CURRENT quantity is fixed, so the
// worked examples in README.md stay true. Columns:
// [id, product, supplier, batch number, quantity now, expiry (days from today), received (days ago), purchase cost]
export const DEMO_BATCHES = [
  [1, 1, 1, 'DOL500-A', 40, 87, 120, 1.3], [2, 1, 1, 'DOL500-B', 100, 290, 20, 1.3],
  [3, 2, 1, 'DOL1G-2411', 12, 20, 200, 1.75], [4, 2, 1, 'DOL1G-2602', 80, 400, 30, 1.75],
  [5, 3, 1, 'EFF-2310', 6, -12, 300, 2.1], [6, 3, 1, 'EFF-2506', 45, 200, 90, 2.1], [7, 3, 1, 'EFF-2601', 60, 380, 15, 2.15],
  [8, 4, 2, 'ADV-2504', 8, 150, 110, 3.6], [9, 4, 2, 'ADV-2509', 5, 320, 40, 3.6],
  [10, 5, 1, 'ASP-2411', 25, 9, 250, 2.6], [11, 5, 1, 'ASP-2507', 40, 240, 60, 2.6],
  [12, 6, 2, 'VOL-2505', 18, 180, 100, 5.4], [13, 6, 2, 'VOL-2601', 24, 420, 25, 5.4],
  [14, 7, 2, 'ZYR-2412', 30, 27, 220, 4.4], [15, 7, 2, 'ZYR-2511', 50, 365, 35, 4.4],
  [16, 8, 2, 'CLA-2309', 4, -40, 330, 4.9], [17, 8, 2, 'CLA-2506', 9, 210, 80, 4.9],
  [18, 9, 3, 'RHI-2501', 14, 60, 150, 3], [19, 9, 3, 'RHI-2509', 30, 300, 45, 3],
  [20, 10, 3, 'STR-2503', 22, 120, 130, 3.9], [21, 10, 3, 'STR-2604', 48, 500, 50, 3.9], [22, 10, 3, 'STR-2608', 36, 620, 10, 3.95],
  [23, 11, 1, 'SME-2411', 10, 5, 260, 4.1], [24, 11, 1, 'SME-2508', 35, 270, 55, 4.1],
  [25, 12, 3, 'GAV-2502', 0, 90, 170, 5.7], [26, 12, 3, 'GAV-2510', 16, 330, 40, 5.7],
  [27, 13, 1, 'SPA-2504', 28, 140, 115, 3.2], [28, 13, 1, 'SPA-2512', 60, 410, 30, 3.2],
  [29, 14, 2, 'IMO-2310', 3, -5, 310, 3.7], [30, 14, 2, 'IMO-2506', 0, 200, 95, 3.7],
  [31, 15, 3, 'VTC-2411', 15, 15, 240, 3.4], [32, 15, 3, 'VTC-2602', 70, 450, 20, 3.4],
  [33, 16, 3, 'MAG-2507', 20, 230, 70, 6], [34, 16, 3, 'MAG-2605', 40, 540, 15, 6],
  [35, 17, 3, 'SUP-2503', 5, 100, 140, 11.5], [36, 17, 3, 'SUP-2512', 12, 390, 30, 11.5],
  [37, 18, 2, 'BEP-2502', 7, 75, 160, 5.6], [38, 18, 2, 'BEP-2308', 2, -90, 380, 5.6],
  [39, 19, 2, 'BIA-2508', 14, 260, 65, 7.9], [40, 19, 2, 'BIA-2607', 20, 600, 12, 7.9],
  [41, 20, 1, 'BET-2412', 11, 29, 230, 3.3], [42, 20, 1, 'BET-2610', 26, 700, 18, 3.3],
  [43, 21, 1, 'AUG-2503', 18, 110, 125, 8.8], [44, 21, 1, 'AUG-2510', 40, 330, 40, 8.8], [45, 21, 1, 'AUG-2603', 30, 480, 10, 8.85],
  [46, 22, 1, 'CLM-2412', 9, 22, 210, 4.1], [47, 22, 1, 'CLM-2509', 35, 290, 50, 4.1],
  [48, 23, 2, 'ZIT-2505', 1, 160, 105, 9.8], [49, 23, 2, 'ZIT-2310', 4, -20, 320, 9.8],
  [50, 24, 3, 'AML-2506', 22, 190, 85, 6.9], [51, 24, 3, 'AML-2601', 45, 420, 22, 6.9],
  [52, 25, 3, 'COV-2504', 16, 130, 120, 10.9], [53, 25, 3, 'COV-2511', 30, 365, 33, 10.9],
  [54, 26, 2, 'TAH-2502', 6, 80, 155, 15.2], [55, 26, 2, 'TAH-2510', 2, 310, 45, 15.2],
  [56, 27, 1, 'GLU-2505', 50, 170, 95, 3.4], [57, 27, 1, 'GLU-2604', 90, 520, 20, 3.4],
  [58, 28, 3, 'VEN-2412', 13, 18, 225, 4.5], [59, 28, 3, 'VEN-2509', 25, 300, 48, 4.5],
  [60, 29, 2, 'INE-2507', 19, 220, 75, 10.1], [61, 29, 2, 'INE-2603', 27, 470, 14, 10.1],
  [62, 30, 1, 'LEV-2311', 8, -3, 290, 2.5], [63, 30, 1, 'LEV-2508', 33, 250, 62, 2.5], [64, 30, 1, 'LEV-2602', 40, 430, 16, 2.5],
];

// Products the demo scenarios depend on: never reserved, written off or
// put on a waiting list by the generator.
export const DEMO_PROTECTED_PRODUCTS = [4, 8, 14, 18, 23, 26];

export const PRODUCT_IMAGES = [
  'doliprane-500.jpg', 'doliprane-1000.jpg', 'efferalgan-500.jpg', 'advil-200.jpg', 'aspegic-500.jpg',
  'voltarene-emulgel.jpg', 'zyrtec-10.jpg', 'clarityne-10.jpg', 'rhinathiol.jpg', 'strepsils-honey-lemon.jpg',
  'smecta.jpg', 'gaviscon.jpg', 'spasfon-80.jpg', 'imodium-2.jpg', 'vitamine-c-upsa.jpg',
  'magne-b6.jpg', 'supradyn-energy.jpg', 'bepanthen.jpg', 'biafine.jpg', 'betadine.jpg',
  'augmentin-1g.jpg', 'clamoxyl-500.jpg', 'zithromax-250.jpg', 'amlor-5.jpg', 'coversyl-5.jpg',
  'tahor-20.jpg', 'glucophage-850.jpg', 'ventoline.jpg', 'inexium-20.jpg', 'levothyrox-50.jpg',
];

// Staff. The first four accounts are the demo accounts (README.md).
// hire = days ago; left = days ago (status 'left'); leave = [from, to] in days
// relative to today (status 'on_leave' when today is inside it).
export const STAFF = [
  { id: 1, name: 'Nadia Ben Salah', email: 'admin@jasmin.example', role: 'admin', phone: '+21671000001', dob: '1980-03-14', address: '5 Rue du Jasmin, Tunis', language: 'ar', hire: 2190, salary: null },
  { id: 2, name: 'Karim Trabelsi', email: 'pharmacist@jasmin.example', role: 'pharmacist', phone: '+21671000002', dob: '1985-07-02', address: '18 Avenue de Carthage, Tunis', language: 'en', hire: 1460, salary: 2400 },
  { id: 3, name: 'Sami Gharbi', email: 'cashier@jasmin.example', role: 'cashier', phone: '+21671000003', dob: '1996-11-21', address: '3 Rue Ibn Khaldoun, Ariana', language: 'en', hire: 548, salary: 1150 },
  { id: 5, name: 'Hela Jaziri', email: 'hela.jaziri@jasmin.example', role: 'pharmacist', phone: '+21671000005', dob: '1988-02-17', address: '9 Rue de Rome, Tunis', language: 'fr', hire: 900, salary: 2350 },
  { id: 6, name: 'Mehdi Bouaziz', email: 'mehdi.bouaziz@jasmin.example', role: 'pharmacist', phone: '+21671000006', dob: '1991-09-30', address: '14 Avenue Farhat Hached, Le Bardo', language: 'fr', hire: 400, salary: 2200 },
  { id: 7, name: 'Rim Chaabane', email: 'rim.chaabane@jasmin.example', role: 'pharmacist', phone: '+21671000007', dob: '1995-05-11', address: '2 Rue des Orangers, La Marsa', language: 'ar', hire: 200, salary: 2100 },
  { id: 8, name: 'Amine Ferchichi', email: 'amine.ferchichi@jasmin.example', role: 'cashier', phone: '+21671000008', dob: '1994-12-03', address: '31 Rue Mongi Slim, Ariana', language: 'ar', hire: 700, salary: 1200 },
  { id: 9, name: 'Ines Hamdi', email: 'ines.hamdi@jasmin.example', role: 'cashier', phone: '+21671000009', dob: '1998-06-25', address: '7 Rue Alain Savary, El Menzah', language: 'fr', hire: 330, salary: 1100 },
  { id: 10, name: 'Walid Jlassi', email: 'walid.jlassi@jasmin.example', role: 'cashier', phone: '+21671000010', dob: '1989-04-19', address: '56 Avenue Hédi Chaker, Tunis', language: 'ar', hire: 1000, salary: 1250 },
  { id: 11, name: 'Sonia Ayari', email: 'sonia.ayari@jasmin.example', role: 'cashier', phone: '+21671000011', dob: '1999-01-08', address: '11 Rue de la Liberté, Ben Arous', language: 'fr', hire: 150, salary: 1080 },
  { id: 12, name: 'Bilel Khemiri', email: 'bilel.khemiri@jasmin.example', role: 'cashier', phone: '+21671000012', dob: '1993-08-14', address: '4 Rue du Lac Léman, Lac 2', language: 'ar', hire: 620, salary: 1150, leave: [-18, 10] },
  { id: 13, name: 'Nour Ben Ammar', email: 'nour.benammar@jasmin.example', role: 'cashier', phone: '+21671000013', dob: '2001-10-02', address: '19 Avenue Charles de Gaulle, Tunis', language: 'en', hire: 60, salary: 1050 },
  { id: 14, name: 'Hatem Dridi', email: 'hatem.dridi@jasmin.example', role: 'cashier', phone: '+21671000014', dob: '1987-03-27', address: '8 Rue de Marseille, La Goulette', language: 'ar', hire: 1100, salary: 1180, left: 120 },
];

export const DEMO_CUSTOMER = {
  id: 4, name: 'Leila Mansour', email: 'customer@jasmin.example', phone: '+21620000004', dob: '1992-05-09',
  address: '27 Rue de Marseille, Tunis', language: 'fr', createdDaysAgo: 30,
};

export const FIRST_NAMES = [
  'Amira', 'Asma', 'Bochra', 'Emna', 'Farah', 'Fatma', 'Hanen', 'Hiba', 'Imen', 'Jihen', 'Khadija', 'Malek', 'Manel', 'Marwa',
  'Meriem', 'Mouna', 'Nadia', 'Nesrine', 'Olfa', 'Rania', 'Salma', 'Sana', 'Sarra', 'Souad', 'Wafa', 'Yosra', 'Zeineb', 'Houda',
  'Achraf', 'Adel', 'Ahmed', 'Ali', 'Anis', 'Aymen', 'Bassem', 'Chokri', 'Fares', 'Firas', 'Habib', 'Hamza', 'Hichem', 'Iheb',
  'Khaled', 'Lotfi', 'Mahdi', 'Marouane', 'Mohamed', 'Mounir', 'Nabil', 'Oussama', 'Rached', 'Riadh', 'Skander', 'Slim', 'Tarek',
  'Wassim', 'Yassine', 'Zied',
];
export const LAST_NAMES = [
  'Ammar', 'Ayadi', 'Baccar', 'Belhaj', 'Ben Ali', 'Ben Romdhane', 'Ben Youssef', 'Bouzid', 'Chebbi', 'Cherif', 'Dhaouadi',
  'Elloumi', 'Feki', 'Gharsalli', 'Guesmi', 'Hammami', 'Hannachi', 'Jebali', 'Kammoun', 'Karoui', 'Kchaou', 'Ksouri', 'Mabrouk',
  'Masmoudi', 'Mejri', 'Nasri', 'Ouertani', 'Riahi', 'Saidi', 'Sassi', 'Selmi', 'Slama', 'Tlili', 'Toumi', 'Zouari', 'Zribi',
];
export const STREETS = [
  'Rue de Marseille', 'Rue Ibn Khaldoun', 'Rue de la Liberté', 'Avenue Habib Bourguiba', 'Avenue Charles de Gaulle', 'Rue de Rome',
  'Avenue Farhat Hached', 'Rue Mongi Slim', 'Rue Alain Savary', 'Rue des Orangers', 'Rue du Lac Léman', 'Avenue Hédi Chaker',
  'Rue des Jasmins', 'Rue Abou El Kacem Chebbi', 'Rue d\'Espagne', 'Avenue de la République',
];
export const CITIES = ['Tunis', 'La Marsa', 'Ariana', 'Le Bardo', 'El Menzah', 'Ben Arous', 'La Goulette', 'Manouba', 'Carthage', 'Lac 2'];

export const REJECTION_REASONS = [
  'The prescription is needed before we can prepare this order. Please bring it to the pharmacy.',
  'This medicine is not suitable together with your other treatment. Please call the pharmacy.',
  'The quantity asked is more than one treatment. Please call us to adjust it.',
  'This product is out of stock at our supplier for several weeks.',
];
export const WRITE_OFF_REASONS = [
  'Box damaged on the shelf',
  'Packaging crushed during delivery',
  'Dropped and broken bottle',
  'Seal broken, cannot be sold',
];
export const EXPIRY_WRITE_OFF_REASON = 'Expired: removed from the shelf and sent for destruction';

export const REVIEW_COMMENTS = {
  5: [
    'Very kind and patient staff, they explained everything.',
    'The order was ready quickly, perfect.',
    'Excellent advice from the pharmacist.',
    'Delivery on time and the driver was polite.',
    'Always well received, my family pharmacy.',
    'Fast and professional, thank you.',
    'They called me as soon as my medicine was back in stock.',
  ],
  4: [
    'Good service, a little waiting at the counter.',
    'Order ready on time. Parking is difficult.',
    'Helpful staff, prices are fair.',
    'Good advice, but the shop was crowded.',
    'Delivery arrived a bit late but everything was there.',
  ],
  3: [
    'Correct, but I waited 20 minutes for my order.',
    'One product was missing, they gave it to me the next day.',
    'Average experience, the website could show stock better.',
  ],
  2: [
    'The order was not ready when I came, I had to come back.',
    'Long wait at the counter at the end of the day.',
    'Delivery was two hours late.',
  ],
  1: [
    'Rude answer on the phone, very disappointed.',
    'My order was cancelled without a call.',
    'Waited 40 minutes and the medicine was not there.',
  ],
};
export const ABUSIVE_COMMENT = 'Worst place in town, these people are thieves and idiots!!!';
export const OWNER_REPLIES = [
  'Thank you for telling us. We are sorry for the wait and have added a cashier at the busiest hours.',
  'We are sorry. Please call us so we can understand what happened and fix it.',
  'Thank you for your feedback. We now send a text message when an order is ready.',
];

export const MEETINGS_PAST = [
  ['Monthly team meeting', 'Back office', 'Sales of the month\nHoliday schedule\nQuestions', 'Sales up 8%. Holiday schedule agreed. Sami will train Nour on the card terminal.'],
  ['Winter stock planning', 'Back office', 'Cold and flu products\nOrders to suppliers', 'Order more syrups and Fervex before December. Check expiry dates of Vitamin C.'],
  ['Safety and hygiene', 'Back office', 'Cold chain for insulin\nCleaning plan', 'Fridge temperature log to be filled twice a day. New cleaning plan posted in the back office.'],
  ['Online orders review', 'Online: https://meet.example/jasmin-team', 'Pickup delays\nNot collected orders', 'Send the ready notice earlier. Keep the 48-hour rule. Call customers after 24 hours.'],
  ['Monthly team meeting', 'Back office', 'Results\nCustomer reviews', 'Average rating 4.4. Two complaints about waiting at 18:00: one more cashier on weekday evenings.'],
  ['New prescription software', 'Back office', 'Demo of the new screens', 'Everyone tried the new screens. Hela collects questions for the supplier.'],
  ['Pharmacists: antibiotics stock', 'Back office', 'Antibiotic shortages\nAlternatives', 'Keep two boxes of each antibiotic for urgent cases. Check Zithromax every Monday.'],
  ['Monthly team meeting', 'Back office', 'Summer hours\nSun care shelf', 'Sun care shelf moved to the entrance. Summer hours start in June.'],
  ['Delivery service', 'Online: https://meet.example/jasmin-team', 'Delivery zones\nCash on delivery', 'Deliveries limited to Tunis and the northern suburbs. Driver gives a receipt for each delivery.'],
  ['Quarterly review', 'Back office', 'Margin and stock value\nWrite-offs', 'Write-offs lower than last quarter. Order smaller quantities of slow-moving products.'],
];
export const MEETINGS_UPCOMING = [
  ['Monthly team meeting', 'Back office', 'Sales of the month\nNew Year schedule'],
  ['Night duty planning', 'Back office', 'Saturday duty rota\nSafety at night'],
  ['Customer service training', 'Online: https://meet.example/jasmin-team', 'Answering the phone\nHandling complaints'],
  ['Inventory count', 'Shop floor', 'Yearly stock count\nWho counts which shelf'],
];
