import { withinFourMs } from '../4851/planted.mjs';

export function besideInRecord() {
  const { spike, arms: { 'kit-gpui-component': gpuiComponent, ...arms } } = withinFourMs();
  return {
    spike,
    arms,
    kit_gpui_component: gpuiComponent,
    decision: 'build: kit p99 2.980 ms net of the blank arm; panel missed (the panel guest refuses it); against 4 ms',
  };
}

export function gpuiComponentDropped() {
  const { kit_gpui_component, ...record } = besideInRecord();
  return record;
}

export function gpuiComponentAsAnArm() {
  const { kit_gpui_component, decision, ...record } = besideInRecord();
  return { ...record, arms: { ...record.arms, 'kit-gpui-component': kit_gpui_component }, decision };
}
