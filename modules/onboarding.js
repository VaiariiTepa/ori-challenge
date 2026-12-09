/* ============================================================
   ORI-CHALLENGE — ONBOARDING (Feature 6)
   Source : ROADMAP Feature 6, PLAN-REFONTE §4.4
   3 écrans tutoriel (détection, calibration, résultat), skip
   à tout moment, affiché uniquement au premier lancement.
   ============================================================ */

import { isOnboardingDone, markOnboardingDone } from './storage.js';
import { CAL } from './cal-constants.js';
import { openModal, closeModal } from './modal.js';

const $ = (s) => document.querySelector(s);

const STEPS = [
  {
    icon: '🧍',
    title: 'Bienvenue !',
    text: 'Pose ton téléphone à hauteur du bassin, avec assez de recul pour cadrer ton corps en entier. L’analyse caméra reste sur ton appareil.'
  },
  {
    icon: '🌊',
    title: 'Prépare ton repère',
    text: `La calibration vise ${CAL.TARGET_CYCLES} fa’arapu à ton rythme naturel ; ${CAL.MIN_CYCLES} peuvent suffire si le signal est stable. Le compteur estime les cycles de mouvement visibles ; il n’évalue pas la qualité de la danse. Si tu débutes en ’ori, apprends le geste avec une personne enseignante avant ce défi.`
  },
  {
    icon: '🏆',
    title: 'Regarde ton résultat',
    text: 'Challenge et Rythmé affichent des fa’arapu ou une cadence ; Fun donne des points. Compare tes résultats avec les mêmes réglages. XP et niveaux suivent ta pratique dans l’application, pas ta maîtrise artistique.'
  }
];

let currentStep = 0;
let onFinish = null;

function showOnboarding(finishCb) {
  onFinish = finishCb || (() => {});
  currentStep = 0;
  renderStep();
  const overlay = $('#onboarding-overlay');
  if (overlay) {
    overlay.classList.add('open');
    overlay.setAttribute('aria-hidden', 'false');
    openModal(overlay, { initialFocus: '#onb-next', onEscape: skip });
  }
}

function renderStep() {
  const step = STEPS[currentStep];
  $('#onb-icon').textContent = step.icon;
  $('#onb-title').textContent = step.title;
  $('#onb-text').textContent = step.text;
  $('#onb-count').textContent = `${currentStep + 1}/${STEPS.length}`;
  $('#onb-next').textContent = currentStep === STEPS.length - 1 ? 'Commencer' : 'Suivant';

  // Dots de progression
  const dots = $('#onb-dots');
  if (dots) {
    dots.innerHTML = '';
    STEPS.forEach((_, i) => {
      const d = document.createElement('span');
      if (i === currentStep) d.classList.add('active');
      dots.appendChild(d);
    });
  }
}

function next() {
  if (currentStep < STEPS.length - 1) {
    currentStep++;
    renderStep();
  } else {
    finish();
  }
}

function finish() {
  const overlay = $('#onboarding-overlay');
  if (overlay) {
    overlay.classList.remove('open');
    overlay.setAttribute('aria-hidden', 'true');
    closeModal(overlay);
  }
  markOnboardingDone();
  if (onFinish) onFinish();
}

function skip() {
  finish();
}

function initOnboarding() {
  $('#onb-next')?.addEventListener('click', next);
  $('#onb-skip')?.addEventListener('click', skip);
}

/** Lance l'onboarding au premier lancement uniquement (OB-01/OB-05) */
function maybeShowOnboarding(finishCb) {
  if (!isOnboardingDone()) {
    showOnboarding(finishCb);
  } else if (finishCb) {
    finishCb();
  }
}

export { initOnboarding, maybeShowOnboarding, showOnboarding };
