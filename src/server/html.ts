import { parse, type DefaultTreeAdapterTypes as Html } from "parse5";

export { parse as parseHtml };
export type HtmlElement = Html.Element;
export type HtmlDocument = Html.Document;

/** 按文档顺序遍历。外部网页层级不受控，不递归，也不执行页面代码。 */
function* descendants(root: Html.ParentNode, skip?: ReadonlySet<string>) {
  const stack = root.childNodes.slice().reverse();
  while (stack.length) {
    const node = stack.pop()!;
    if ("tagName" in node) {
      if (skip?.has(node.tagName)) continue;
      for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]);
    }
    yield node;
  }
}

export function elements(root: Html.ParentNode, skip?: ReadonlySet<string>): HtmlElement[] {
  const result: HtmlElement[] = [];
  for (const node of descendants(root, skip)) if ("tagName" in node) result.push(node);
  return result;
}

export function textOf(root: Html.ParentNode | undefined, skip?: ReadonlySet<string>) {
  if (!root) return "";
  const parts = [];
  for (const node of descendants(root, skip)) if ("value" in node) parts.push(node.value);
  return parts.join("");
}

export function attribute(node: HtmlElement | undefined, name: string) {
  return node?.attrs.find(attr => attr.name === name && !attr.namespace)?.value;
}

export function nextElement(node: HtmlElement) {
  const siblings = node.parentNode?.childNodes;
  if (!siblings) return;
  for (let i = siblings.indexOf(node) + 1; i < siblings.length; i++) {
    const sibling = siblings[i];
    if ("tagName" in sibling) return sibling;
  }
}
