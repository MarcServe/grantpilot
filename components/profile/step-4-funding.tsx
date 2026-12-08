"use client";

import { useState, useCallback } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Input } from "@/components/ui/input";
import {
  CO_FUNDING_CAPACITY,
  DOCUMENT_READINESS,
  FUNDING_POSITION,
  FUNDING_URGENCY,
  step4Schema,
  type Step4Data,
  FUNDING_PURPOSES,
  PREFERRED_OPPORTUNITY_TYPES,
  REIMBURSEMENT_READINESS,
  PERSONAL_GUARANTEE,
} from "@/lib/validations/profile";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { FundingAmountSelect } from "./funding-amount-select";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Loader2,
  Lightbulb,
  Sparkles,
  Target,
  Wand2,
  Star,
  Brain,
  Wrench,
  Users,
  TrendingUp,
  Briefcase,
  Leaf,
  GraduationCap,
  Globe,
  FlaskConical,
  Shield,
  MoreHorizontal,
  DollarSign,
  Megaphone,
  Cpu,
} from "lucide-react";
import { toast } from "sonner";

interface Step4Props {
  defaultValues: Partial<Step4Data>;
  onSubmit: (data: Step4Data) => Promise<void>;
  onFindMatches?: (data: Step4Data) => Promise<void>;
  onBack: () => void;
  isPending: boolean;
  profileContext?: {
    businessName: string;
    sector: string;
    description: string;
    missionStatement?: string;
    employeeCount?: number | null;
    annualRevenue?: number | null;
  };
}

const PURPOSE_ICONS: Record<string, React.ReactNode> = {
  "Marketing & Customer Acquisition": <Megaphone className="h-3.5 w-3.5" />,
  "Product Development": <Wrench className="h-3.5 w-3.5" />,
  "Research & Development": <Brain className="h-3.5 w-3.5" />,
  "Hiring & Team Expansion": <Users className="h-3.5 w-3.5" />,
  "Equipment & Infrastructure": <Briefcase className="h-3.5 w-3.5" />,
  "Business Expansion / New Markets": <TrendingUp className="h-3.5 w-3.5" />,
  "Working Capital": <DollarSign className="h-3.5 w-3.5" />,
  "Technology & Software": <Cpu className="h-3.5 w-3.5" />,
  "Training & Skills Development": <GraduationCap className="h-3.5 w-3.5" />,
  "Sustainability & Green Initiatives": <Leaf className="h-3.5 w-3.5" />,
  "Export & International Growth": <Globe className="h-3.5 w-3.5" />,
  "Prototyping & Testing": <FlaskConical className="h-3.5 w-3.5" />,
  "IP & Patent Filing": <Shield className="h-3.5 w-3.5" />,
  "Other": <MoreHorizontal className="h-3.5 w-3.5" />,
};

const PURPOSE_GROUPS: { label: string; items: string[] }[] = [
  {
    label: "Product & Innovation",
    items: ["Product Development", "Research & Development", "Prototyping & Testing", "Technology & Software"],
  },
  {
    label: "Business Growth",
    items: ["Hiring & Team Expansion", "Business Expansion / New Markets", "Export & International Growth"],
  },
  {
    label: "Operations",
    items: ["Marketing & Customer Acquisition", "Working Capital", "Equipment & Infrastructure"],
  },
  {
    label: "Strategic",
    items: ["Sustainability & Green Initiatives", "Training & Skills Development", "IP & Patent Filing", "Other"],
  },
];

interface AIRecommendation {
  recommendedPurposes: string[];
  fundingRangeMin: number;
  fundingRangeMax: number;
  fundingRangeReason: string;
  strategyHint: string;
  compatibleGrantTypes: string[];
}

export function Step4Funding({
  defaultValues,
  onSubmit,
  onFindMatches,
  onBack,
  isPending,
  profileContext,
}: Step4Props) {
  const form = useForm<z.input<typeof step4Schema>, unknown, Step4Data>({
    resolver: zodResolver(step4Schema),
    defaultValues: {
      fundingMin: defaultValues.fundingMin ?? undefined,
      fundingMax: defaultValues.fundingMax ?? undefined,
      fundingPurposes: defaultValues.fundingPurposes ?? [],
      fundingDetails: defaultValues.fundingDetails ?? "",
      fundingUrgency: defaultValues.fundingUrgency ?? "",
      fundingPosition: defaultValues.fundingPosition ?? "",
      documentReadiness: defaultValues.documentReadiness ?? "",
      preferredOpportunityTypes: defaultValues.preferredOpportunityTypes ?? [],
      coFundingCapacity: defaultValues.coFundingCapacity ?? "",
      reimbursementReadiness: defaultValues.reimbursementReadiness ?? "",
      coFundingAvailable: defaultValues.coFundingAvailable ?? "",
      matchFundingDetails: defaultValues.matchFundingDetails ?? "",
      fundingNeededBy: defaultValues.fundingNeededBy ?? "",
      personalGuarantee: defaultValues.personalGuarantee ?? "",
    },
  });

  const [aiRecommendation, setAiRecommendation] = useState<AIRecommendation | null>(null);
  const [loadingAI, setLoadingAI] = useState<string | null>(null);
  const [, setGeneratedSummary] = useState<string | null>(null);

  const callAI = useCallback(async (action: string, extra?: Record<string, unknown>) => {
    if (!profileContext?.businessName || !profileContext?.sector) {
      toast.error("Complete your business profile first (steps 1-2)");
      return null;
    }
    setLoadingAI(action);
    try {
      const res = await fetch("/api/profile/funding-strategy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          businessName: profileContext.businessName,
          sector: profileContext.sector,
          description: profileContext.description,
          missionStatement: profileContext.missionStatement,
          employeeCount: profileContext.employeeCount,
          annualRevenue: profileContext.annualRevenue,
          selectedPurposes: form.getValues("fundingPurposes"),
          fundingMin: form.getValues("fundingMin"),
          fundingMax: form.getValues("fundingMax"),
          ...extra,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        toast.error(data.error ?? "GrantsCopilot request failed");
        return null;
      }
      return await res.json();
    } catch {
      toast.error("Something went wrong");
      return null;
    } finally {
      setLoadingAI(null);
    }
  }, [profileContext, form]);

  async function handleGetRecommendations() {
    const result = await callAI("recommend");
    if (!result) return;
    setAiRecommendation(result);
    toast.success("GrantsCopilot recommendations ready");
  }

  async function handleApplyRecommendations() {
    if (!aiRecommendation) return;
    if (aiRecommendation.recommendedPurposes?.length) {
      form.setValue("fundingPurposes", aiRecommendation.recommendedPurposes, { shouldValidate: true });
    }
    if (aiRecommendation.fundingRangeMin) {
      form.setValue("fundingMin", aiRecommendation.fundingRangeMin, { shouldValidate: true });
    }
    if (aiRecommendation.fundingRangeMax) {
      form.setValue("fundingMax", aiRecommendation.fundingRangeMax, { shouldValidate: true });
    }
    toast.success("Recommendations applied — review and adjust as needed");
  }

  async function handleGenerateSummary() {
    const result = await callAI("generate_summary");
    if (!result?.summary) return;
    setGeneratedSummary(result.summary);
    form.setValue("fundingDetails", result.summary, { shouldValidate: true });
    toast.success("Funding summary generated");
  }

  function toPlanLine(item: unknown): string {
    if (typeof item === "string") return item;
    if (item != null && typeof item === "object") {
      const o = item as Record<string, unknown>;
      const s =
        (typeof o.text === "string" && o.text) ||
        (typeof o.milestone === "string" && o.milestone) ||
        (typeof o.content === "string" && o.content) ||
        (typeof o.title === "string" && o.title) ||
        (typeof o.description === "string" && o.description);
      if (s) return s;
    }
    return String(item ?? "");
  }

  async function handleGeneratePlan() {
    const result = await callAI("generate_plan");
    if (!result) return;
    const milestones = (result.milestones ?? []).map((m: unknown, i: number) => `${i + 1}. ${toPlanLine(m)}`);
    const outcomes = (result.outcomes ?? []).map((o: unknown) => `• ${toPlanLine(o)}`);
    const planText = [
      result.summary ?? "",
      "",
      "Key Milestones:",
      ...milestones,
      "",
      "Expected Outcomes:",
      ...outcomes,
    ].join("\n");
    setGeneratedSummary(planText);
    form.setValue("fundingDetails", planText, { shouldValidate: true });
    toast.success("Funding plan generated");
  }

  const watchedPurposes = form.watch("fundingPurposes") ?? [];

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onFindMatches ?? onSubmit)} className="min-w-0 space-y-6">

        {profileContext?.businessName && (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleGetRecommendations}
              disabled={!!loadingAI}
              className="w-full gap-2 whitespace-normal sm:w-auto"
            >
              {loadingAI === "recommend" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
              GrantsCopilot Funding Strategy
            </Button>
          </div>
        )}

        {aiRecommendation && (
          <Card className="border-blue-200 bg-blue-50/50 dark:border-blue-800 dark:bg-blue-950/30">
            <CardContent className="space-y-4 pt-4">
              <div className="flex items-start gap-2">
                <Lightbulb className="mt-0.5 h-4 w-4 text-blue-600 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-blue-900 dark:text-blue-100">Funding Strategy Insight</p>
                  <p className="mt-1 text-sm text-blue-800 dark:text-blue-200">{aiRecommendation.strategyHint}</p>
                </div>
              </div>

              {aiRecommendation.fundingRangeReason && (
                <div className="flex items-start gap-2">
                  <Target className="mt-0.5 h-4 w-4 text-blue-600 shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-blue-900 dark:text-blue-100">
                      Suggested range: £{aiRecommendation.fundingRangeMin?.toLocaleString()} – £{aiRecommendation.fundingRangeMax?.toLocaleString()}
                    </p>
                    <p className="text-xs text-blue-700 dark:text-blue-300">{aiRecommendation.fundingRangeReason}</p>
                  </div>
                </div>
              )}

              {aiRecommendation.compatibleGrantTypes?.length > 0 && (
                <div>
                  <p className="mb-1.5 text-xs font-medium text-blue-900 dark:text-blue-100">Eligible Grant Categories</p>
                  <div className="flex flex-wrap gap-1.5">
                    {aiRecommendation.compatibleGrantTypes.map((t) => (
                      <Badge key={t} variant="secondary" className="text-xs">{t}</Badge>
                    ))}
                  </div>
                </div>
              )}

              <Button
                type="button"
                size="sm"
                onClick={handleApplyRecommendations}
                className="gap-2"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Apply GrantsCopilot Recommendations
              </Button>
            </CardContent>
          </Card>
        )}

        <div className="space-y-4">
          <FormLabel>Funding Range (GBP)</FormLabel>
          <p className="text-xs text-muted-foreground">
            Choose the funding range you want to explore. Pick an amount below or choose Custom amount for an exact figure. This is a preference, not a commitment to apply.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="fundingMin"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm text-muted-foreground">Minimum</FormLabel>
                  <FormControl>
                    <FundingAmountSelect bound="minimum" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="fundingMax"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm text-muted-foreground">Maximum</FormLabel>
                  <FormControl>
                    <FundingAmountSelect bound="maximum" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </div>

        {/* Your terms: used to screen every grant's money areas (amount, timing, guarantees, cash). */}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="fundingNeededBy"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Money needed in the bank by</FormLabel>
                <FormControl>
                  <Input type="date" name={field.name} value={field.value ?? ""} onChange={field.onChange} onBlur={field.onBlur} />
                </FormControl>
                <p className="text-muted-foreground text-xs">
                  Grants that close or pay out after this date are flagged.
                </p>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="personalGuarantee"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Personal guarantee</FormLabel>
                <FormControl>
                  <select
                    name={field.name}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    aria-label="Personal guarantee"
                  >
                    <option value="">— Select —</option>
                    {PERSONAL_GUARANTEE.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </FormControl>
                <p className="text-muted-foreground text-xs">
                  Loans and finance often ask a director to guarantee repayment personally.
                </p>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <FormField
            control={form.control}
            name="fundingUrgency"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Funding urgency</FormLabel>
                <FormControl>
                  <select
              name={field.name}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    aria-label="Funding urgency"
                  >
                    <option value="">— Select urgency —</option>
                    {FUNDING_URGENCY.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </FormControl>
                <p className="text-muted-foreground text-xs">
                  Helps prioritise urgent deadlines and quick wins.
                </p>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="fundingPosition"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Funding position</FormLabel>
                <FormControl>
                  <select
              name={field.name}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    aria-label="Funding position"
                  >
                    <option value="">— Select position —</option>
                    {FUNDING_POSITION.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </FormControl>
                <p className="text-muted-foreground text-xs">
                  Flags co-funding, reimbursement, and low-risk funding needs.
                </p>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="documentReadiness"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Document readiness</FormLabel>
                <FormControl>
                  <select
              name={field.name}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    aria-label="Document readiness"
                  >
                    <option value="">— Select readiness —</option>
                    {DOCUMENT_READINESS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </FormControl>
                <p className="text-muted-foreground text-xs">
                  Choose “No documents ready yet” if you are just exploring. You can find grants without uploading a pitch deck or any files.
                </p>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="fundingPurposes"
          render={() => (
            <FormItem data-field="fundingPurposes" tabIndex={-1}>
              <FormLabel>How will you use the funding?</FormLabel>
              <p className="text-sm text-muted-foreground">Select all that apply</p>
              <div className="mt-3 space-y-5">
                {PURPOSE_GROUPS.map((group) => (
                  <div key={group.label}>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{group.label}</p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {group.items.filter((p) => FUNDING_PURPOSES.includes(p as typeof FUNDING_PURPOSES[number])).map((purpose) => {
                        const isRecommended = aiRecommendation?.recommendedPurposes?.includes(purpose);
                        return (
                          <FormField
                            key={purpose}
                            control={form.control}
                            name="fundingPurposes"
                            render={({ field }) => (
                              <FormItem className={`flex min-w-0 items-center gap-2 space-y-0 rounded-md border p-2 transition-colors ${isRecommended ? "border-blue-200 bg-blue-50/50 dark:border-blue-800" : ""} ${field.value?.includes(purpose) ? "border-primary/50 bg-primary/5" : ""}`}>
                                <FormControl>
                                  <Checkbox
                                    checked={field.value?.includes(purpose)}
                                    onCheckedChange={(checked) => {
                                      const current = field.value ?? [];
                                      field.onChange(
                                        checked
                                          ? [...current, purpose]
                                          : current.filter((v: string) => v !== purpose)
                                      );
                                    }}
                                  />
                                </FormControl>
                                <span className="text-muted-foreground">{PURPOSE_ICONS[purpose]}</span>
                                <FormLabel className="min-w-0 flex-1 cursor-pointer text-sm font-normal leading-snug">
                                  {purpose}
                                </FormLabel>
                                {isRecommended && (
                                  <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500 shrink-0" />
                                )}
                              </FormItem>
                            )}
                          />
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="preferredOpportunityTypes"
          render={() => (
            <FormItem>
              <FormLabel>Preferred opportunity types</FormLabel>
              <p className="text-sm text-muted-foreground">
                GrantsCopilot will still show strong grant matches, but this helps prioritise what you want to act on first.
              </p>
              <FormControl>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {PREFERRED_OPPORTUNITY_TYPES.map((type) => (
                    <FormField
                      key={type}
                      control={form.control}
                      name="preferredOpportunityTypes"
                      render={({ field }) => (
                        <FormItem className="flex min-w-0 items-center gap-2 space-y-0 rounded-md border p-2">
                          <FormControl>
                            <Checkbox
                              checked={field.value?.includes(type)}
                              onCheckedChange={(checked) => {
                                const current = field.value ?? [];
                                field.onChange(
                                  checked
                                    ? [...current, type]
                                    : current.filter((value: string) => value !== type)
                                );
                              }}
                            />
                          </FormControl>
                          <FormLabel className="min-w-0 flex-1 cursor-pointer text-sm font-normal leading-snug">
                            {type}
                          </FormLabel>
                        </FormItem>
                      )}
                    />
                  ))}
                </div>
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="coFundingCapacity"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Co-funding capacity</FormLabel>
                <FormControl>
                  <select
              name={field.name}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    aria-label="Co-funding capacity"
                  >
                    <option value="">— Select capacity —</option>
                    {CO_FUNDING_CAPACITY.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="reimbursementReadiness"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Reimbursement readiness</FormLabel>
                <FormControl>
                  <select
              name={field.name}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    aria-label="Reimbursement readiness"
                  >
                    <option value="">— Select readiness —</option>
                    {REIMBURSEMENT_READINESS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </FormControl>
                <p className="text-muted-foreground text-xs">
                  Some grants pay in arrears. This lets GrantsCopilot flag cash-flow blockers before you apply.
                </p>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="fundingDetails"
          render={({ field }) => (
            <FormItem>
              <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <FormLabel className="leading-snug">
                  Funding Use Summary{" "}
                  <span className="text-muted-foreground font-normal">(optional)</span>
                </FormLabel>
                <div className="grid grid-cols-1 gap-1.5 min-[430px]:grid-cols-2 sm:flex sm:shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleGenerateSummary}
                    disabled={!!loadingAI || watchedPurposes.length === 0}
                    className="h-auto min-h-8 w-full gap-1.5 whitespace-normal px-2 py-1.5 text-xs sm:w-auto"
                  >
                    {loadingAI === "generate_summary" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                    Generate Summary
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleGeneratePlan}
                    disabled={!!loadingAI || watchedPurposes.length === 0}
                    className="h-auto min-h-8 w-full gap-1.5 whitespace-normal px-2 py-1.5 text-xs sm:w-auto"
                  >
                    {loadingAI === "generate_plan" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Brain className="h-3 w-3" />}
                    Generate Plan
                  </Button>
                </div>
              </div>
              <FormControl>
                <Textarea
                  placeholder={"Example:\n• Build product v1 platform\n• Deploy pilot with 3 organisations\n• Complete testing and validation\n• Launch scalable SaaS platform"}
                  rows={6}
                  className="max-w-full resize-y overflow-x-hidden text-base leading-7 sm:text-sm"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="coFundingAvailable"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Co-funding Available (optional)</FormLabel>
              <FormControl>
                <Textarea
                  placeholder="e.g. We can contribute £20,000 from retained earnings, or 30% match funding is secured."
                  rows={3}
                  className="max-w-full resize-y overflow-x-hidden text-base leading-7 sm:text-sm"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="matchFundingDetails"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Match Funding Details (optional)</FormLabel>
              <FormControl>
                <Textarea
                  placeholder="Describe confirmed or planned match funding, investor contributions, partner cash/in-kind support..."
                  rows={3}
                  className="max-w-full resize-y overflow-x-hidden text-base leading-7 sm:text-sm"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <p className="text-xs text-muted-foreground">
          GrantsCopilot uses this information to match your business with relevant grants and prepare stronger application materials.
        </p>

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Button type="button" variant="outline" onClick={onBack} disabled={isPending} className="w-full sm:w-auto">
            Back
          </Button>
          <div className="flex flex-col gap-2 sm:flex-row">
            {onFindMatches && <Button type="button" variant="outline" disabled={isPending}
              className="h-auto w-full whitespace-normal sm:w-auto" onClick={form.handleSubmit(onSubmit)}>
              Save and continue profile
            </Button>}
            <Button type="submit" disabled={isPending} className="h-auto w-full whitespace-normal sm:w-auto">
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {onFindMatches ? "Save & find grants" : "Save & Next"}
            </Button>
          </div>
        </div>
      </form>
    </Form>
  );
}
