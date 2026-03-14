function toPythonSafeJson(value) {
  return JSON.stringify(value || {}, null, 2)
    .replace(/\\/g, "\\\\")
    .replace(/'''/g, "\\'\\'\\'");
}

function generateTreeScript(animation = {}, narrationSteps = []) {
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

    def normalize_tree_array(self, example_input):
        if isinstance(example_input, list):
            return example_input[:15]

        if isinstance(example_input, dict):
            for key in ["tree", "nodes", "values", "input", "data", "array", "levelOrder"]:
                if key in example_input and isinstance(example_input[key], list):
                    return example_input[key][:15]

        return []

    def format_input_lines(self, example_input):
        lines = []
        if isinstance(example_input, dict):
            for key, value in list(example_input.items())[:6]:
                lines.append(f"{key}: {self.safe_text(value, 26)}")
        elif isinstance(example_input, list):
            lines.append("tree: " + self.safe_text(example_input, 34))
        elif example_input not in (None, ""):
            lines.append("input: " + self.safe_text(example_input, 34))
        else:
            lines.append("Input not provided")
        return lines

    def get_step_tree_array(self, details, fallback_tree):
        if isinstance(details, dict):
            for key in ["tree", "nodes", "values", "levelOrder"]:
                if isinstance(details.get(key), list):
                    return details[key][:15]
        return fallback_tree[:15]

    def build_tree_layout(self, tree_array):
        nodes = {}
        positions = {}
        edges = []

        n = len(tree_array)
        if n == 0:
            return nodes, positions, edges

        valid_indices = [i for i, val in enumerate(tree_array) if val is not None]
        if not valid_indices:
            return nodes, positions, edges

        levels = int(math.floor(math.log2(max(valid_indices) + 1))) + 1 if valid_indices else 1

        for i in valid_indices:
            level = int(math.floor(math.log2(i + 1)))
            level_start = 2 ** level - 1
            position_in_level = i - level_start
            total_in_level = 2 ** level

            x_span = max(6.5 - level * 0.65, 1.4)
            x = ((position_in_level + 0.5) / total_in_level - 0.5) * x_span * 2
            y = 1.55 - level * 1.02

            positions[i] = np.array([x, y, 0])
            nodes[i] = tree_array[i]

            left = 2 * i + 1
            right = 2 * i + 2

            if left < n and tree_array[left] is not None:
                edges.append((i, left))
            if right < n and tree_array[right] is not None:
                edges.append((i, right))

        return nodes, positions, edges

    def build_result_list_visual(self, result_values):
        if not isinstance(result_values, list):
            result_values = []

        title = Text("Result", font_size=22, color=PURPLE_B)

        cells = VGroup()
        shown = result_values[:8]
        for value in shown:
            box = RoundedRectangle(width=0.62, height=0.52, corner_radius=0.08)
            box.set_stroke(PURPLE_C, width=1.6)
            box.set_fill(PURPLE_E, opacity=0.10)
            txt = Text(self.safe_text(value, 6), font_size=20, color=YELLOW)
            txt.move_to(box.get_center())
            cells.add(VGroup(box, txt))

        if len(cells) > 0:
            cells.arrange(RIGHT, buff=0.08)
            title.next_to(cells, UP, buff=0.10)
            return VGroup(title, cells)
        else:
            empty = Text("[]", font_size=22, color=GREY_B)
            empty.next_to(title, DOWN, buff=0.10)
            return VGroup(title, empty)

    def build_queue_visual(self, queue_values):
        if not isinstance(queue_values, list):
            queue_values = []

        shown = queue_values[:6]
        title = Text("Queue", font_size=20, color=TEAL_B)

        cells = VGroup()
        for value in shown:
            box = RoundedRectangle(width=0.56, height=0.48, corner_radius=0.08)
            box.set_stroke(TEAL_C, width=1.4)
            box.set_fill(TEAL_E, opacity=0.10)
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

    def build_tree_visual(self, tree_array, details):
        tree_array = tree_array[:15]
        nodes, positions, edges = self.build_tree_layout(tree_array)

        if not nodes:
            empty_box = RoundedRectangle(width=4.4, height=1.4, corner_radius=0.12)
            empty_box.set_stroke(BLUE_C, width=2.4)
            empty_box.set_fill(BLUE_E, opacity=0.08)
            empty_text = Text("Empty Tree", font_size=26, color=GREY_B)
            empty_text.move_to(empty_box.get_center())
            title = Text("Binary Tree", font_size=24, color=BLUE_B)
            title.next_to(empty_box, UP, buff=0.14)
            return VGroup(title, empty_box, empty_text)

        edge_group = VGroup()
        for parent, child in edges:
            line = Line(positions[parent], positions[child], stroke_width=3)
            line.set_color(GREY_B)
            edge_group.add(line)

        node_group = VGroup()
        circle_map = {}

        visited_set = set()
        if isinstance(details, dict) and isinstance(details.get("visited"), list):
            visited_set = set(details["visited"])

        current_candidates = set()
        if isinstance(details, dict):
            for key in ["current", "node", "currentNode", "root", "targetNode"]:
                if key in details and details[key] is not None:
                    current_candidates.add(details[key])

        found_value = None
        if isinstance(details, dict) and "found" in details:
            found_value = details["found"]

        for idx, value in nodes.items():
            circle = Circle(radius=0.28)
            circle.move_to(positions[idx])
            circle.set_stroke(WHITE, width=2)

            fill_opacity = 0.0
            fill_color = BLACK

            if value in visited_set or idx in visited_set:
                fill_color = GREEN
                fill_opacity = 0.25

            if value in current_candidates or idx in current_candidates:
                fill_color = YELLOW
                fill_opacity = 0.35
                circle.set_stroke(YELLOW, width=4)

            if found_value is not None and (value == found_value or idx == found_value):
                fill_color = BLUE
                fill_opacity = 0.35
                circle.set_stroke(BLUE, width=4)

            circle.set_fill(fill_color, opacity=fill_opacity)

            label = Text(self.safe_text(value, 6), font_size=22)
            label.move_to(circle.get_center())

            node = VGroup(circle, label)
            node_group.add(node)
            circle_map[idx] = circle

        title = Text("Binary Tree", font_size=24, color=BLUE_B)
        title.next_to(node_group, UP, buff=0.18)

        pointer_labels = VGroup()
        if isinstance(details, dict):
            for key in ["current", "root", "slow", "fast", "targetNode"]:
                if key in details and details[key] is not None:
                    target = details[key]
                    matched_idx = None

                    if isinstance(target, int) and target in circle_map:
                        matched_idx = target
                    else:
                        for idx, value in nodes.items():
                            if value == target:
                                matched_idx = idx
                                break

                    if matched_idx is not None:
                        color = YELLOW if key in ["current", "root"] else TEAL_B if key == "slow" else RED
                        label = Text(str(key), font_size=16, color=color)
                        label.next_to(circle_map[matched_idx], UP, buff=0.10)
                        pointer_labels.add(label)

        group = VGroup(title, edge_group, node_group, pointer_labels)
        return group

    def build_detail_text(self, details):
        if not isinstance(details, dict):
            return "No details"

        parts = []

        for key in ["current", "node", "currentNode", "target", "found", "depth", "level", "result", "status"]:
            if key in details:
                parts.append(f"{key}: {self.safe_text(details[key], 16)}")

        if "visited" in details and isinstance(details["visited"], list):
            parts.append(f"visited: {self.safe_text(details['visited'], 18)}")

        if "queue" in details and isinstance(details["queue"], list):
            parts.append(f"queue size: {len(details['queue'])}")

        return " | ".join(parts[:6]) if parts else "Processing tree step"

    def construct(self):
        animation = ANIMATION or {}
        example_input = animation.get("exampleInput", {})
        execution_steps = animation.get("executionSteps", []) or []

        if not execution_steps:
            execution_steps = [{
                "step": 1,
                "action": "Initialize tree traversal",
                "details": {"status": "No steps provided"}
            }]

        base_tree = self.normalize_tree_array(example_input)

        title = Text("Tree Visualization", font_size=34, weight=BOLD)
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
        first_tree = self.get_step_tree_array(first_details, base_tree)

        tree_visual = self.build_tree_visual(first_tree, first_details)
        tree_visual.scale(0.78)
        tree_visual.move_to(left_panel.get_center()).shift(DOWN * 0.92)
        self.play(FadeIn(tree_visual), run_time=1.0)

        step_box = RoundedRectangle(width=5.2, height=2.05, corner_radius=0.14)
        step_box.set_fill(GREEN_E, opacity=0.10)
        step_box.set_stroke(GREEN_C, width=2)
        step_box.next_to(step_title, DOWN, buff=0.30)

        variable_box = RoundedRectangle(width=5.2, height=1.35, corner_radius=0.14)
        variable_box.set_fill(TEAL_E, opacity=0.10)
        variable_box.set_stroke(TEAL_C, width=2)
        variable_box.next_to(step_box, DOWN, buff=0.28)

        aux_box = RoundedRectangle(width=5.2, height=1.25, corner_radius=0.14)
        aux_box.set_fill(PURPLE_E, opacity=0.10)
        aux_box.set_stroke(PURPLE_C, width=2)
        aux_box.next_to(variable_box, DOWN, buff=0.26)

        step_group = VGroup(
            Text("Step 1", font_size=22, color=YELLOW_B),
            Text("Initialize tree", font_size=22),
            Text("", font_size=16, color=GREY_A)
        )
        step_group.arrange(DOWN, aligned_edge=LEFT, buff=0.14)
        step_group.move_to(step_box.get_center())
        step_group.align_to(step_box, LEFT).shift(RIGHT * 0.22)

        variable_title = Text("State / Variables", font_size=20, color=TEAL_B)
        variable_title.next_to(variable_box.get_top(), DOWN, buff=0.14)

        variable_text = Text("Waiting for updates...", font_size=17)
        variable_text.move_to(variable_box.get_center()).shift(DOWN * 0.06)

        aux_title = Text("Result / Queue", font_size=20, color=PURPLE_B)
        aux_title.next_to(aux_box.get_top(), DOWN, buff=0.12)

        initial_aux = VGroup(
            self.build_result_list_visual([]).scale(0.78),
            self.build_queue_visual([]).scale(0.78)
        )
        initial_aux.arrange(DOWN, buff=0.18)
        initial_aux.move_to(aux_box.get_center()).shift(DOWN * 0.02)

        self.play(Create(step_box), FadeIn(step_group), run_time=0.9)
        self.play(Create(variable_box), FadeIn(variable_title), FadeIn(variable_text), run_time=0.9)
        self.play(Create(aux_box), FadeIn(aux_title), FadeIn(initial_aux), run_time=0.9)

        aux_content = initial_aux

        for idx, step_data in enumerate(execution_steps):
            details = step_data.get("details", {}) if isinstance(step_data, dict) else {}
            step_number = step_data.get("step", idx + 1)
            action = step_data.get("action", "Process tree")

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

            step_tree = self.get_step_tree_array(details, base_tree)
            new_tree_visual = self.build_tree_visual(step_tree, details)
            new_tree_visual.scale(0.78)
            new_tree_visual.move_to(tree_visual.get_center())

            result_values = details.get("resultList", details.get("result", []))
            if not isinstance(result_values, list):
                result_values = []

            queue_values = details.get("queue", [])
            if not isinstance(queue_values, list):
                queue_values = []

            new_aux = VGroup(
                self.build_result_list_visual(result_values).scale(0.78),
                self.build_queue_visual(queue_values).scale(0.78)
            )
            new_aux.arrange(DOWN, buff=0.18)
            new_aux.move_to(aux_box.get_center()).shift(DOWN * 0.02)

            self.play(
                ReplacementTransform(step_group, new_step_group),
                ReplacementTransform(variable_text, new_variable_text),
                ReplacementTransform(tree_visual, new_tree_visual),
                ReplacementTransform(aux_content, new_aux),
                run_time=1.2
            )

            step_group = new_step_group
            variable_text = new_variable_text
            tree_visual = new_tree_visual
            aux_content = new_aux
            self.wait(1.45 if narration_text else 1.0)

        final_result = "Visualization complete"
        last_details = execution_steps[-1].get("details", {}) if execution_steps else {}
        if isinstance(last_details, dict):
            if "result" in last_details and not isinstance(last_details["result"], list):
                final_result = f"Result: {self.safe_text(last_details['result'], 28)}"
            elif "status" in last_details:
                final_result = f"Status: {self.safe_text(last_details['status'], 28)}"
            elif "resultList" in last_details and isinstance(last_details["resultList"], list):
                final_result = f"Result: {self.safe_text(last_details['resultList'], 28)}"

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

module.exports = generateTreeScript;
