import { WidgetType } from "@codemirror/view";

function widgetTemplate(id: string): HTMLElement {
	const element = window.document.querySelector<HTMLTemplateElement>(`#${id}`)
		?.content.querySelector("span");
	if (!element) throw new Error(`Missing editor template: ${id}`);
	return element;
}

const bulletTemplate = widgetTemplate("bullet-widget");
const checkboxTemplate = widgetTemplate("checkbox-widget");
const ruleTemplate = widgetTemplate("rule-widget");

/** Rendered "•" in place of a `-`, `*` or `+` list marker. */
export class BulletWidget extends WidgetType {
	eq(): boolean {
		return true;
	}

	toDOM(): HTMLElement {
		return window.document.importNode(bulletTemplate, true);
	}
}

/** Clickable checkbox in place of a `- [ ]` / `- [x]` task marker. */
export class CheckboxWidget extends WidgetType {
	constructor(readonly checked: boolean) {
		super();
	}

	eq(other: CheckboxWidget): boolean {
		return other.checked === this.checked;
	}

	toDOM(): HTMLElement {
		const wrap = window.document.importNode(checkboxTemplate, true);
		wrap.querySelector("input")!.checked = this.checked;
		return wrap;
	}

	ignoreEvent(): boolean {
		return false;
	}
}

/** Horizontal line in place of `---`, `***` or `___`. */
export class RuleWidget extends WidgetType {
	eq(): boolean {
		return true;
	}

	toDOM(): HTMLElement {
		return window.document.importNode(ruleTemplate, true);
	}
}
