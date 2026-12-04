/* Version des mesures de mouvement. Les sessions sans champ de version
   appartiennent au moteur historique v1 : leurs valeurs restent inchangées. */
export const COUNTING_METRIC_VERSION = 2;

/* Une amplitude calibrée avec un autre traitement du signal ne doit pas
   être réutilisée silencieusement. Absence de signalVersion = moteur v1. */
export const CALIBRATION_SIGNAL_VERSION = 2;
