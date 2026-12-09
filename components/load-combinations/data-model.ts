export type LoadCombinationEntry = {
  loadCaseId: string;
  factor: number;
};

export type LoadCombinationParams = {
  entries: LoadCombinationEntry[];
};

export type LoadCombinationTemplate = {
  name: string;
  defaultParams: LoadCombinationParams;
};
