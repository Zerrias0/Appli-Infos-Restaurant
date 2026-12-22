import { APPLIANCES, type Column, type TableDef, TABLES } from '../config';
import {
  addRow,
  type Huile,
  type Releve,
  removeRow,
  setOil,
  setRemarques,
  setRowCell,
  setTemperature,
} from '../releve';
import { joinSigned, splitSigned } from '../sign';
import { h } from './dom';

export interface FormContext {
  getState(): Releve;
  update(change: (releve: Releve) => Releve): void;
  today(): string;
}

function card(title: string, ...children: Node[]): HTMLElement {
  return h('section', { class: 'card' }, h('h2', {}, title), ...children);
}

function temperaturesSection(ctx: FormContext): HTMLElement {
  const rows = APPLIANCES.map((appliance) => {
    const inputId = `temp-${appliance.id}`;
    let { negative, digits } = splitSigned(ctx.getState().temperatures[appliance.id] ?? '', appliance.negativeByDefault);

    const sign = h('button', { type: 'button', class: 'sign', 'aria-label': `Signe de ${appliance.label}` }, negative ? '−' : '+');
    const input = h('input', {
      id: inputId,
      type: 'text',
      inputmode: 'decimal',
      autocomplete: 'off',
      placeholder: '—',
      value: digits,
    });

    const commit = (): void => ctx.update((r) => setTemperature(r, appliance.id, joinSigned(negative, digits)));
    input.addEventListener('input', () => {
      digits = input.value;
      commit();
    });
    sign.addEventListener('click', () => {
      negative = !negative;
      sign.textContent = negative ? '−' : '+';
      commit();
    });

    return h(
      'div',
      { class: 'temp-row' },
      h('label', { for: inputId }, appliance.label),
      h('div', { class: 'temp-input' }, sign, input, h('span', { class: 'unit' }, '°C')),
    );
  });
  return card('Relevés de température', ...rows);
}

function dateWithTodayButton(ctx: FormContext, label: string, field: 'changeeLe' | 'filtreeLe'): HTMLElement {
  const id = `huile-${field}`;
  const input = h('input', { id, type: 'date', value: ctx.getState().huile[field] });
  input.addEventListener('change', () => ctx.update((r) => setOil(r, field, input.value)));

  const today = h('button', { type: 'button', class: 'chip' }, "Aujourd'hui");
  today.addEventListener('click', () => {
    input.value = ctx.today();
    ctx.update((r) => setOil(r, field, input.value));
  });

  return h('div', { class: 'field' }, h('label', { for: id }, label), h('div', { class: 'inline' }, input, today));
}

function oilSection(ctx: FormContext): HTMLElement {
  const options: { value: Huile['test']; label: string; tone: string }[] = [
    { value: 'ok', label: 'Test OK', tone: 'ok' },
    { value: 'a_changer', label: 'Non OK — à changer', tone: 'warn' },
  ];
  const choices = options.map((option) => {
    const input = h('input', {
      type: 'radio',
      name: 'huile-test',
      value: option.value,
      checked: ctx.getState().huile.test === option.value,
    });
    input.addEventListener('change', () => ctx.update((r) => setOil(r, 'test', option.value)));
    return h('label', { class: `choice ${option.tone}` }, input, h('span', {}, option.label));
  });

  return card(
    "Gestion de l'huile friteuse",
    h('div', { class: 'choices', role: 'radiogroup', 'aria-label': "Test de l'huile" }, ...choices),
    dateWithTodayButton(ctx, 'Huile changée le', 'changeeLe'),
    dateWithTodayButton(ctx, 'Huile filtrée le', 'filtreeLe'),
  );
}

function cellInput(column: Column, value: string): HTMLInputElement {
  switch (column.type) {
    case 'date':
      return h('input', { type: 'date', value });
    case 'time':
      return h('input', { type: 'time', value });
    case 'number':
      return h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value });
    default:
      return h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'sentences', value });
  }
}

function tableSection(ctx: FormContext, table: TableDef): HTMLElement {
  const list = h('div', { class: 'rows' });

  const renderRows = (): void => {
    const rows = ctx.getState().tables[table.key];
    const cards = rows.map((row, index) => {
      const fields = table.columns.map((column) => {
        const id = `${table.key}-${index}-${column.key}`;
        const input = cellInput(column, row[column.key] ?? '');
        input.id = id;
        input.addEventListener(column.type === 'date' || column.type === 'time' ? 'change' : 'input', () =>
          ctx.update((r) => setRowCell(r, table.key, index, column.key, input.value)),
        );
        return h('div', { class: 'field' }, h('label', { for: id }, column.label), input);
      });

      const remove = h('button', { type: 'button', class: 'link danger' }, 'Supprimer');
      remove.addEventListener('click', () => {
        ctx.update((r) => removeRow(r, table.key, index));
        renderRows();
      });

      return h('div', { class: 'row-card' }, h('div', { class: 'grid' }, ...fields), remove);
    });
    list.replaceChildren(...(cards.length ? cards : [h('p', { class: 'empty' }, 'Aucune ligne.')]));
  };

  const add = h('button', { type: 'button', class: 'secondary' }, '+ Ajouter une ligne');
  add.addEventListener('click', () => {
    ctx.update((r) => addRow(r, table.key));
    renderRows();
    list.querySelector<HTMLInputElement>('.row-card:last-child input')?.focus();
  });

  renderRows();
  return card(table.title, list, add);
}

function remarksSection(ctx: FormContext): HTMLElement {
  const textarea = h('textarea', { id: 'remarques', rows: '3', placeholder: 'Livraison, panne, nettoyage…' });
  textarea.value = ctx.getState().remarques;
  textarea.addEventListener('input', () => ctx.update((r) => setRemarques(r, textarea.value)));
  return card('Remarques', textarea);
}

/** Renders the whole sheet from the current state; call again after a reset. */
export function renderForm(root: HTMLElement, ctx: FormContext): void {
  root.replaceChildren(
    temperaturesSection(ctx),
    oilSection(ctx),
    ...TABLES.map((table) => tableSection(ctx, table)),
    remarksSection(ctx),
  );
}
