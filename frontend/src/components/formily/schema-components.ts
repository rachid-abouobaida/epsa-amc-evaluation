import type { ComponentType } from 'react';
import {
  ArrayItems,
  ArrayTable,
  Cascader,
  Checkbox,
  DatePicker,
  Editable,
  Form,
  FormButtonGroup,
  FormGrid,
  FormItem,
  FormLayout,
  FormStep,
  Input,
  NumberPicker,
  Password,
  PreviewText,
} from '@potop/formily-antd-v6';
import {
  Radio,
  Reset,
  Select,
  Space,
  Submit,
  Switch,
  TimePicker,
  Transfer,
  TreeSelect,
  Upload,
} from '@potop/formily-antd-v6';
import { AsyncSelect } from './async-select';
import { FormSection } from './form-section';

/* oxlint-disable-next-line typescript/no-explicit-any -- the registry dispatches
 * components by dotted string at runtime, so values cannot be typed precisely */
type SchemaComponent = ComponentType<any>;

/**
 * Component registry for `SchemaField`.
 *
 * Formily resolves an `x-component` string with `FormPath.getIn`, i.e. as a
 * *path*: `'Input.TextArea'` is read as `components.Input.TextArea`. Every
 * parent in a dotted name must therefore be registered — the adaptor already
 * attaches its own sub-components (`Input.TextArea`, `PreviewText.Input`,
 * `FormGrid.GridColumn`, `ArrayItems.Item`, …), so registering the parents is
 * what makes the dotted names resolve.
 *
 * A missing parent is **not** an error: Formily renders the literal tag
 * (`<previewtext.input>`) and the field stays empty. If a schema field renders
 * blank, the first thing to check is this map.
 *
 * `FormSection` is a template component of our own: a titled, collapsible block
 * used to group fields in long forms.
 */
export const schemaComponents: Record<string, SchemaComponent> = {
  // Layout & structure
  Form,
  FormLayout,
  FormItem,
  FormGrid,
  FormSection,
  FormStep,
  FormButtonGroup,
  Space,
  ArrayItems,
  ArrayTable,

  // Inputs
  Input,
  NumberPicker,
  Password,
  Select,
  AsyncSelect,
  Radio,
  Checkbox,
  Switch,
  DatePicker,
  TimePicker,
  TreeSelect,
  Cascader,
  Transfer,
  Upload,

  // Read-only presentation
  PreviewText,
  Editable,

  // Actions
  Submit,
  Reset,
};
