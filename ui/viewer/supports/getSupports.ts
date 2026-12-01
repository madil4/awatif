import * as THREE from "three";
import van, { State } from "vanjs-core";
import {
  Geometry,
  Components,
  templates as Templates,
  ComponentsType,
} from "@awatif/components";

export function getSupports({
  geometry,
  components,
  templates,
  displayScale,
  render,
  display,
}: {
  geometry: Geometry;
  components: Components;
  templates: typeof Templates;
  displayScale: State<number>;
  render: () => void;
  display?: { supports: State<boolean> };
}): THREE.Group {
  const group = new THREE.Group();

  if (display?.supports) {
    van.derive(() => {
      group.visible = display.supports.val;
      render();
    });
  }

  van.derive(() => {
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }

    const s = displayScale.val;
    const supportComponents = components.val.get(ComponentsType.SUPPORTS) ?? [];
    const points = geometry.points.val;

    supportComponents.forEach((component) => {
      const supportTemplates = templates.get(ComponentsType.SUPPORTS);
      if (!supportTemplates) return;

      const template = supportTemplates.get(component.templateId);
      if (!template || !("getObject3D" in template)) return;

      component.geometry.forEach((pointId) => {
        const position = points.get(pointId);
        if (!position) return;

        const supportObject = template.getObject3D?.({
          params: ({ ...template.defaultParams, ...component.params }) as any,
          position: position as [number, number, number],
          displayScale: s,
        });

        if (supportObject) group.add(supportObject);
      });
    });

    render();
  });

  return group;
}
