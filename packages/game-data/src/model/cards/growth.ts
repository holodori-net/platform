export interface CardGrowthData {
  levelLimits: Record<
    string,
    {
      consumptions:
        { quantity: number; resourceId: string; resourceType: number }[] | null;
      levelLimit: number;
      limitBreakCount: number;
    }[]
  >;
  levels: Record<
    string,
    {
      exp: number | null;
      level: number;
      liveDeckPowerPermyriadUp: number | null;
      parameterBaseValue: number;
    }[]
  >;
  potentials: Record<
    string,
    { effectType: number; upgradeCount: number; value: number }[]
  >;
  potentialUpgradeItems: Record<string, { itemId: string }>;
}
