function toPythonSafeJson(value) {
  return JSON.stringify(value || {}, null, 2)
    .replace(/\\/g, "\\\\")
    .replace(/'''/g, "\\'\\'\\'");
}

function generateGraphScript(animation = {}, narrationSteps = []) {
  const animationJson = toPythonSafeJson(animation);
  const narrationJson = toPythonSafeJson(narrationSteps);

  return `
from manim import *
import json
import math

ANIMATION = json.loads(r'''${animationJson}''')
NARRATION_STEPS = json.loads(r'''${narrationJson}''')

class AlgorithmScene(Scene):
    def safe_text(self, value, max_len=36):
        text = str(value)
        text = text.replace("\\n", " ")
        return text if len(text) <= max_len else text[:max_len - 3] + "..."

    def extract_graph_data(self, example_input):
        nodes = []
        edges = []
        start = None

        if isinstance(example_input, dict):
            if isinstance(example_input.get("nodes"), list):
                nodes = example_input["nodes"][:10]
            if isinstance(example_input.get("edges"), list):
                edges = example_input["edges"][:20]
            if "start" in example_input:
                start = example_input["start"]

        return nodes, edges, start

    def format_input_lines(self, example_input):
        lines = []
        if isinstance(example_input, dict):
            for key, value in list(example_input.items())[:6]:
                lines.append(f"{key}: {self.safe_text(value, 28)}")
        elif example_input not in (None, ""):
            lines.append("input: " + self.safe_text(example_input, 34))
        else:
            lines.append("Input not provided")
        return lines

    def get_step_graph(self, details, fallback_nodes, fallback_edges):
        nodes = fallback_nodes
        edges = fallback_edges

        if isinstance(details, dict):
            if isinstance(details.get("nodes"), list):
                nodes = details["nodes"][:10]
            if isinstance(details.get("edges"), list):
                edges = details["edges"][:20]

        return nodes, edges

    def normalize_edge(self, edge):
        if isinstance(edge, list) and len(edge) >= 2:
            return edge[0], edge[1]
        if isinstance(edge, tuple) and len(edge) >= 2:
            return edge[0], edge[1]
        return None

    def build_graph_visual(self, nodes, edges, details):
        nodes = list(nodes)[:10]
        edges = list(edges)[:20]

        if not nodes:
            empty_box = RoundedRectangle(width=4.4, height=1.4, corner_radius=0.12)
            empty_box.set_stroke(BLUE_C, width=2.4)
            empty_box.set_fill(BLUE_E, opacity=0.08)
            empty_text = Text("Empty Graph", font_size=26, color=GREY_B)
            empty_text.move_to(empty_box.get_center())
            title = Text("Graph", font_size=24, color=BLUE_B)
            title.next_to(empty_box, UP, buff=0.14)
            return VGroup(title, empty_box, empty_text)

        positions = {}
        radius = 2.0
        count = len(nodes)

        for i, node in enumerate(nodes):
            angle = 2 * math.pi * i / max(count, 1)
            x = radius * math.cos(angle)
            y = radius * math.sin(angle) * 0.75
            positions[node] = np.array([x, y, 0])

        node_map = {}
        edge_group = VGroup()

        for raw_edge in edges:
            normalized = self.normalize_edge(raw_edge)
            if not normalized:
                continue

            u, v = normalized
            if u in positions and v in positions:
                line = Line(positions[u], positions[v], stroke_width=3)
                line.set_color(GREY_B)
                edge_group.add(line)

        visited_set = set()
        if isinstance(details, dict) and isinstance(details.get("visited"), list):
            visited_set = set(details["visited"])

        current_candidates = set()
        if isinstance(details, dict):
            for key in ["current", "node", "currentNode", "start", "targetNode"]:
                if key in details and details[key] is not None:
                    current_candidates.add(details[key])

        found_value = None
        if isinstance(details, dict) and "found" in details:
            found_value = details["found"]

        node_group = VGroup()
        circle_lookup = {}

        for node in nodes:
            circle = Circle(radius=0.28)
            circle.move_to(positions[node])
            circle.set_stroke(WHITE, width=2)

            fill_color = BLACK
            fill_opacity = 0.0

            if node in visited_set:
                fill_color = GREEN
                fill_opacity = 0.25

            if node in current_candidates:
                fill_color = YELLOW
                fill_opacity = 0.35
                circle.set_stroke(YELLOW, width=4)

            if found_value is not None and node == found_value:
                fill_color = BLUE
                fill_opacity = 0.35
                circle.set_stroke(BLUE, width=4)

            circle.set_fill(fill_color, opacity=fill_opacity)

            label = Text(self.safe_text(node, 6), font_size=22)
            label.move_to(circle.get_center())

            group = VGroup(circle, label)
            node_group.add(group)
            node_map[node] = group
            circle_lookup[node] = circle

        pointer_labels = VGroup()
        if isinstance(details, dict):
            for key in ["current", "start", "targetNode"]:
                if key in details and details[key] in circle_lookup:
                    color = YELLOW if key == "current" else BLUE
                    label = Text(str(key), font_size=16, color=color)
                    label.next_to(circle_lookup[details[key]], UP, buff=0.10)
                    pointer_labels.add(label)

        title = Text("Graph", font_size=24, color=BLUE_B)
        title.next_to(node_group, UP, buff=0.18)

        return VGroup(title, edge_group, node_group, pointer_labels)

    def build_linear_box(self, title_text, values, stroke_color, fill_color):
        title = Text(title_text, font_size=20, color=stroke_color)
        values = values if isinstance(values, list) else []
        shown = values[:6]

        cells = VGroup()
        for value in shown:
            box = RoundedRectangle(width=0.56, height=0.48, corner_radius=0.08)
            box.set_stroke(stroke_color, width=1.4)
            box.set_fill(fill_color, opacity=0.10)
            txt = Text(self.safe_text(value, 6), font_size=18)
            txt.move_to(box.get_center())
            cells.add(VGroup(box, txt))

        if len(cells) > 0:
            cells.arrange(RIGHT, buff=0.06)
            title.next_to(cells, UP, buff=0.08)
            return VGroup(title, cells)

        empty = Text("empty", font_size=18, color=GREY_B)
        empty.next_to(title, DOWN, buff=0.08)
        return VGroup(title, empty)

    def build_detail_text(self, details):
        if not isinstance(details, dict):
            return "No details"

        parts = []
        for key in ["current", "node", "currentNode", "start", "target", "found", "result", "status"]:
            if key in details:
                parts.append(f"{key}: {self.safe_text(details[key], 16)}")

        if "visited" in details and isinstance(details["visited"], list):
            parts.append(f"visited: {self.safe_text(details['visited'], 18)}")

        if "queue" in details and isinstance(details["queue"], list):
            parts.append(f"queue size: {len(details['queue'])}")

        if "stack" in details and isinstance(details["stack"], list):
            parts.append(f"stack size: {len(details['stack'])}")

        return " | ".join(parts[:6]) if parts else "Processing graph step"

    def construct(self):
        animation = ANIMATION or {}
        example_input = animation.get("exampleInput", {})
        execution_steps = animation.get("executionSteps", []) or []

        if not execution_steps:
            execution_steps = [{
                "step": 1,
                "action": "Initialize graph traversal",
                "details": {"status": "No steps provided"}
            }]

        base_nodes, base_edges, base_start = self.extract_graph_data(example_input)

        title = Text("Graph Visualization", font_size=34, weight=BOLD)
        title.to_edge(UP)
        self.play(FadeIn(title, shift=DOWN), run_time=1.0)

        left_panel = RoundedRectangle(width=7.3, height=5.8, corner_radius=0.16)
        left_panel.set_fill(BLUE_E, opacity=0.08)
        left_panel.set_stroke(BLUE_C, width=2)
        left_panel.to_corner(UL).shift(DOWN * 0.7 + RIGHT * 0.35)

        right_panel = RoundedRectangle(width=5.9, height=5.8, corner_radius=0.16)
        right_panel.set_fill(GREY_E, opacity=0.08)
        right_panel.set_stroke(GREY_C, width=2)
        right_panel.to_corner(UR).shift(DOWN * 0.7 + LEFT * 0.35)

        input_title = Text("Input", font_size=24, color=BLUE_B)
        input_title.next_to(left_panel.get_top(), DOWN, buff=0.16)

        step_title = Text("Execution Trace", font_size=24, color=GREEN_B)
        step_title.next_to(right_panel.get_top(), DOWN, buff=0.16)

        self.play(
            Create(left_panel),
            Create(right_panel),
            FadeIn(input_title),
            FadeIn(step_title),
            run_time=1.0
        )

        input_lines = self.format_input_lines(example_input)
        input_text = VGroup(*[
            Text(line, font_size=19).scale(0.82) for line in input_lines
        ])
        input_text.arrange(DOWN, aligned_edge=LEFT, buff=0.14)
        input_text.next_to(input_title, DOWN, buff=0.22)
        input_text.align_to(left_panel, LEFT).shift(RIGHT * 0.20)

        self.play(
            LaggedStart(*[FadeIn(line, shift=RIGHT * 0.2) for line in input_text], lag_ratio=0.1),
            run_time=0.9
        )

        first_details = execution_steps[0].get("details", {}) if execution_steps else {}
        first_nodes, first_edges = self.get_step_graph(first_details, base_nodes, base_edges)

        graph_visual = self.build_graph_visual(first_nodes, first_edges, first_details)
        graph_visual.scale(0.80)
        graph_visual.move_to(left_panel.get_center()).shift(DOWN * 0.92)
        self.play(FadeIn(graph_visual), run_time=1.0)

        step_box = RoundedRectangle(width=5.2, height=2.05, corner_radius=0.14)
        step_box.set_fill(GREEN_E, opacity=0.10)
        step_box.set_stroke(GREEN_C, width=2)
        step_box.next_to(step_title, DOWN, buff=0.30)

        variable_box = RoundedRectangle(width=5.2, height=1.35, corner_radius=0.14)
        variable_box.set_fill(TEAL_E, opacity=0.10)
        variable_box.set_stroke(TEAL_C, width=2)
        variable_box.next_to(step_box, DOWN, buff=0.28)

        aux_box = RoundedRectangle(width=5.2, height=1.45, corner_radius=0.14)
        aux_box.set_fill(PURPLE_E, opacity=0.10)
        aux_box.set_stroke(PURPLE_C, width=2)
        aux_box.next_to(variable_box, DOWN, buff=0.26)

        step_group = VGroup(
            Text("Step 1", font_size=22, color=YELLOW_B),
            Text("Initialize graph", font_size=22),
            Text("", font_size=16, color=GREY_A)
        )
        step_group.arrange(DOWN, aligned_edge=LEFT, buff=0.14)
        step_group.move_to(step_box.get_center())
        step_group.align_to(step_box, LEFT).shift(RIGHT * 0.22)

        variable_title = Text("State / Variables", font_size=20, color=TEAL_B)
        variable_title.next_to(variable_box.get_top(), DOWN, buff=0.14)

        variable_text = Text("Waiting for updates...", font_size=17)
        variable_text.move_to(variable_box.get_center()).shift(DOWN * 0.06)

        aux_title = Text("Visited / Queue", font_size=20, color=PURPLE_B)
        aux_title.next_to(aux_box.get_top(), DOWN, buff=0.12)

        initial_aux = VGroup(
            self.build_linear_box("Visited", [], PURPLE_C, PURPLE_E).scale(0.78),
            self.build_linear_box("Queue", [], TEAL_C, TEAL_E).scale(0.78)
        )
        initial_aux.arrange(DOWN, buff=0.18)
        initial_aux.move_to(aux_box.get_center()).shift(DOWN * 0.04)

        self.play(Create(step_box), FadeIn(step_group), run_time=0.9)
        self.play(Create(variable_box), FadeIn(variable_title), FadeIn(variable_text), run_time=0.9)
        self.play(Create(aux_box), FadeIn(aux_title), FadeIn(initial_aux), run_time=0.9)

        aux_content = initial_aux

        for idx, step_data in enumerate(execution_steps):
            details = step_data.get("details", {}) if isinstance(step_data, dict) else {}
            step_number = step_data.get("step", idx + 1)
            action = step_data.get("action", "Process graph")

            narration_text = ""
            if idx < len(NARRATION_STEPS):
                narration_text = self.safe_text(NARRATION_STEPS[idx], 62)

            new_step_group = VGroup(
                Text(f"Step {step_number}", font_size=22, color=YELLOW_B),
                Text(self.safe_text(action, 30), font_size=22),
                Text(self.build_detail_text(details), font_size=16, color=GREY_A)
            )
            new_step_group.arrange(DOWN, aligned_edge=LEFT, buff=0.14)
            new_step_group.move_to(step_box.get_center())
            new_step_group.align_to(step_box, LEFT).shift(RIGHT * 0.22)

            state_text = narration_text if narration_text else self.build_detail_text(details)
            new_variable_text = Text(state_text, font_size=17)
            new_variable_text.move_to(variable_box.get_center()).shift(DOWN * 0.06)

            step_nodes, step_edges = self.get_step_graph(details, base_nodes, base_edges)
            new_graph_visual = self.build_graph_visual(step_nodes, step_edges, details)
            new_graph_visual.scale(0.80)
            new_graph_visual.move_to(graph_visual.get_center())

            visited_values = details.get("visited", [])
            if not isinstance(visited_values, list):
                visited_values = []

            queue_values = details.get("queue", details.get("stack", []))
            if not isinstance(queue_values, list):
                queue_values = []

            new_aux = VGroup(
                self.build_linear_box("Visited", visited_values, PURPLE_C, PURPLE_E).scale(0.78),
                self.build_linear_box("Queue/Stack", queue_values, TEAL_C, TEAL_E).scale(0.78)
            )
            new_aux.arrange(DOWN, buff=0.18)
            new_aux.move_to(aux_box.get_center()).shift(DOWN * 0.04)

            self.play(
                ReplacementTransform(step_group, new_step_group),
                ReplacementTransform(variable_text, new_variable_text),
                ReplacementTransform(graph_visual, new_graph_visual),
                ReplacementTransform(aux_content, new_aux),
                run_time=1.2
            )

            step_group = new_step_group
            variable_text = new_variable_text
            graph_visual = new_graph_visual
            aux_content = new_aux
            self.wait(1.45 if narration_text else 1.0)

        final_result = "Visualization complete"
        last_details = execution_steps[-1].get("details", {}) if execution_steps else {}
        if isinstance(last_details, dict):
            if "result" in last_details and not isinstance(last_details["result"], list):
                final_result = f"Result: {self.safe_text(last_details['result'], 28)}"
            elif "status" in last_details:
                final_result = f"Status: {self.safe_text(last_details['status'], 28)}"
            elif "visited" in last_details and isinstance(last_details["visited"], list):
                final_result = f"Visited: {self.safe_text(last_details['visited'], 28)}"

        summary_box = RoundedRectangle(width=13.2, height=0.95, corner_radius=0.12)
        summary_box.set_fill(PURPLE_E, opacity=0.14)
        summary_box.set_stroke(PURPLE_C, width=2)
        summary_box.to_edge(DOWN).shift(UP * 0.15)

        summary = Text(final_result, font_size=24, color=PURPLE_B)
        summary.move_to(summary_box.get_center())

        self.play(Create(summary_box), FadeIn(summary), run_time=1.0)
        self.wait(2.2)
`;
}

module.exports = generateGraphScript;
