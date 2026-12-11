import type { WorkflowDeliveryDescriptor, WorkflowDescribeResponse, WorkflowListItem } from "./catalogTypes.js";
import { type WorkflowRunDeps, type FlowResult } from "./deps.js";
export declare function formatWorkflowList(workflows: WorkflowListItem[]): string;
export declare function deliveryTypeWord(type: string): string;
export declare function deliveryContractLines(deliveries: WorkflowDeliveryDescriptor[] | undefined): string[];
export declare function formatDescribe(res: WorkflowDescribeResponse): string;
export declare function listFlow(json: boolean, deps: WorkflowRunDeps): Promise<FlowResult>;
export declare function describeFlow(workflowRef: string, opts: {
    json: boolean;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
