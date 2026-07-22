export interface TempOnboardingData {
  native: string;
  target: string;
  purpose: string;
  selected_goals: string[];
  experience_level: string;
  preferred_mode: string;
  reminder_enabled: boolean;
}

let tempOnboardingData: TempOnboardingData | null = null;

export const tempOnboardingStore = {
  set(data: TempOnboardingData) {
    tempOnboardingData = data;
  },
  get(): TempOnboardingData | null {
    return tempOnboardingData;
  },
  clear() {
    tempOnboardingData = null;
  }
};
