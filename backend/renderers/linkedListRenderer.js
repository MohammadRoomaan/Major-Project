function toPythonSafeJson(value) {
  return JSON.stringify(value || {}, null, 2)
    .replace(/\\/g, "\\\\")
    .replace(/'''/g, "\\'\\'\\'");
}

function generateLinkedListScript(animation = {}, narrationSteps = []) {
  const animationJson = toPythonSafeJson(animation);
  const narrationJson = toPythonSafeJson(narrationSteps);

  return `
from manim import *
import json

ANIMATION = json.loads(r'''${animationJson}''')
NARRATION_STEPS = json.loads(r'''${narrationJson}''')

class AlgorithmScene(Scene):
    def safe_text(self, value, max_len=36):
        text = str(value)
        text = text.replace("\\n", " ")
        return text if len(text) <= max_len else text[:max_len - 3] + "..."

    def format_input_lines(self, example_input):
        lines = []
        if isinstance(example_input, dict):
            for key, value in list(example_input.items())[:6]:
                lines.append(f"{key}: {self.safe_text(value, 26)}")
        elif isinstance(example_input, list):
            lines.append("list: " + self.safe_text(example_input, 32))
        elif isinstance(example_input, str):
            lines.append("input: " + self.safe_text(example_input, 32))
        else:
            lines.append("Input not provided")
        return lines

    def extract_base_values(self, example_input):
        if isinstance(example_input, list):
            return [str(x) for x in example_input[:8]]

        if isinstance(example_input, dict):
            for key in ["list", "nodes", "values", "input", "data", "arr", "list1"]:
                if key in example_input and isinstance(example_input[key], list):
                    return [str(x) for x in example_input[key][:8]]

        return []

    def clamp_pointer(self, value, n):
        if value is None:
            return None
        if isinstance(value, int):
            if n <= 0:
                return None
            return max(0, min(value, n - 1))
        return None

    def get_step_values(self, details, base_values):
        if isinstance(details, dict):
            if isinstance(details.get("list"), list):
                return [str(x) for x in details["list"][:8]]
            if isinstance(details.get("nodes"), list):
                return [str(x) for x in details["nodes"][:8]]
        return [str(x) for x in base_values[:8]]

    def pointer_color(self, key):
        mapping = {
            "head": BLUE,
            "tail": ORANGE,
            "current": YELLOW,
            "prev": GREEN,
            "next": PURPLE,
            "slow": TEAL_B,
            "fast": RED,
            "middle": TEAL_B,
            "mid": TEAL_B,
            "left": GREEN,
            "right": ORANGE,
        }
        return mapping.get(str(key), WHITE)

    def build_pointer_labels(self, node_group, node_boxes, pointer_map):
        labels = VGroup()

        above_keys = ["head", "tail", "slow", "fast", "middle", "mid"]
        below_keys = ["prev", "current", "next", "left", "right"]

        n = len(node_boxes)
        if n == 0:
            return labels

        # Above labels
        for idx in range(n):
            node_labels = []
            for key in above_keys:
                if pointer_map.get(key) == idx:
                    node_labels.append(key)

            for tier, key in enumerate(node_labels):
                label = Text(key, font_size=16, color=self.pointer_color(key))
                label.next_to(node_boxes[idx], UP, buff=0.10 + 0.18 * tier)
                labels.add(label)

        # Below labels
        for idx in range(n):
            node_labels = []
            for key in below_keys:
                if pointer_map.get(key) == idx:
                    node_labels.append(key)

            for tier, key in enumerate(node_labels):
                label = Text(key, font_size=16, color=self.pointer_color(key))
                label.next_to(node_boxes[idx], DOWN, buff=0.12 + 0.18 * tier)
                labels.add(label)

        return labels

    def build_linked_list_state(self, values, details):
        values = [str(x) for x in values]
        n = len(values)

        if n == 0:
            empty_box = RoundedRectangle(width=4.2, height=1.2, corner_radius=0.12)
            empty_box.set_stroke(BLUE_C, width=2.5)
            empty_box.set_fill(BLUE_E, opacity=0.08)
            empty_text = Text("Empty Linked List", font_size=26, color=GREY_B)
            empty_text.move_to(empty_box.get_center())
            title = Text("Linked List", font_size=24, color=BLUE_B)
            title.next_to(empty_box, UP, buff=0.14)
            return VGroup(title, empty_box, empty_text)

        node_groups = VGroup()
        node_boxes = []

        for value in values:
            value_box = RoundedRectangle(width=0.90, height=0.62, corner_radius=0.10)
            value_box.set_stroke(WHITE, width=2)
            value_box.set_fill(BLACK, opacity=0)

            value_text = Text(self.safe_text(value, 6), font_size=24)
            value_text.move_to(value_box.get_center())

            next_box = Rectangle(width=0.42, height=0.62)
            next_box.set_stroke(GREY_B, width=1.4)
            next_box.set_fill(BLACK, opacity=0)

            arrow_text = Text("→", font_size=20, color=GREY_B)
            arrow_text.move_to(next_box.get_center())

            node = VGroup(value_box, value_text, next_box, arrow_text)
            node.arrange(RIGHT, buff=0)
            node_groups.add(node)
            node_boxes.append(value_box)

        node_groups.arrange(RIGHT, buff=0.18)

        connectors = VGroup()
        for i in range(len(node_groups) - 1):
            start = node_groups[i][2].get_right()
            end = node_groups[i + 1][0].get_left()
            arrow = Arrow(
                start=start,
                end=end,
                buff=0.05,
                stroke_width=3,
                max_tip_length_to_length_ratio=0.22
            )
            connectors.add(arrow)

        null_text = Text("NULL", font_size=20, color=GREY_B)
        null_text.next_to(node_groups[-1], RIGHT, buff=0.20)

        index_labels = VGroup()
        for idx, node in enumerate(node_groups):
            label = Text(str(idx), font_size=16, color=GREY_B)
            label.next_to(node[0], DOWN, buff=0.10)
            index_labels.add(label)

        title = Text("Linked List", font_size=24, color=BLUE_B)
        title.next_to(node_groups, UP, buff=0.20)

        pointer_map = {}
        if isinstance(details, dict):
            for key in ["head", "tail", "current", "prev", "next", "slow", "fast", "middle", "mid", "left", "right"]:
                if key in details and isinstance(details[key], int):
                    pointer_map[key] = self.clamp_pointer(details[key], n)

        pointer_labels = self.build_pointer_labels(node_groups, node_boxes, pointer_map)

        group = VGroup(title, node_groups, connectors, null_text, index_labels, pointer_labels)
        return group

    def build_detail_text(self, details):
        if not isinstance(details, dict):
            return "No details"

        parts = []

        for key in ["currentValue", "value", "index", "result", "status"]:
            if key in details:
                parts.append(f"{key}: {self.safe_text(details[key], 16)}")

        for key in ["head", "tail", "current", "prev", "next", "slow", "fast", "middle", "mid"]:
            if key in details and details[key] is not None:
                parts.append(f"{key}: {details[key]}")

        if "list" in details and isinstance(details["list"], list):
            parts.append(f"list size: {len(details['list'])}")

        return " | ".join(parts[:6]) if parts else "Processing linked list step"

    def construct(self):
        animation = ANIMATION or {}
        example_input = animation.get("exampleInput", {})
        execution_steps = animation.get("executionSteps", []) or []

        if not execution_steps:
            execution_steps = [{
                "step": 1,
                "action": "Initialize linked list",
                "details": {"list": self.extract_base_values(example_input), "head": 0}
            }]

        title = Text("Linked List Visualization", font_size=34, weight=BOLD)
        title.to_edge(UP)
        self.play(FadeIn(title, shift=DOWN), run_time=1.0)

        left_panel = RoundedRectangle(width=6.4, height=5.6, corner_radius=0.16)
        left_panel.set_fill(BLUE_E, opacity=0.08)
        left_panel.set_stroke(BLUE_C, width=2)
        left_panel.to_corner(UL).shift(DOWN * 0.7 + RIGHT * 0.35)

        right_panel = RoundedRectangle(width=6.9, height=5.6, corner_radius=0.16)
        right_panel.set_fill(GREY_E, opacity=0.08)
        right_panel.set_stroke(GREY_C, width=2)
        right_panel.to_corner(UR).shift(DOWN * 0.7 + LEFT * 0.35)

        input_title = Text("Input", font_size=24, color=BLUE_B)
        input_title.next_to(left_panel.get_top(), DOWN, buff=0.18)

        step_title = Text("Execution Trace", font_size=24, color=GREEN_B)
        step_title.next_to(right_panel.get_top(), DOWN, buff=0.18)

        self.play(
            Create(left_panel),
            Create(right_panel),
            FadeIn(input_title),
            FadeIn(step_title),
            run_time=1.0
        )

        input_lines = self.format_input_lines(example_input)
        input_text = VGroup(*[
            Text(line, font_size=20).scale(0.82) for line in input_lines
        ])
        input_text.arrange(DOWN, aligned_edge=LEFT, buff=0.15)
        input_text.next_to(input_title, DOWN, buff=0.24)
        input_text.align_to(left_panel, LEFT).shift(RIGHT * 0.22)

        self.play(
            LaggedStart(*[FadeIn(line, shift=RIGHT * 0.2) for line in input_text], lag_ratio=0.1),
            run_time=0.9
        )

        base_values = self.extract_base_values(example_input)
        first_details = execution_steps[0].get("details", {}) if execution_steps else {}
        current_values = self.get_step_values(first_details, base_values)

        list_visual = self.build_linked_list_state(current_values, first_details)
        list_visual.scale(0.78)
        list_visual.move_to(left_panel.get_center()).shift(DOWN * 1.05)
        self.play(FadeIn(list_visual), run_time=1.0)

        step_box = RoundedRectangle(width=6.1, height=2.05, corner_radius=0.14)
        step_box.set_fill(GREEN_E, opacity=0.10)
        step_box.set_stroke(GREEN_C, width=2)
        step_box.next_to(step_title, DOWN, buff=0.34)

        variable_box = RoundedRectangle(width=6.1, height=1.45, corner_radius=0.14)
        variable_box.set_fill(TEAL_E, opacity=0.10)
        variable_box.set_stroke(TEAL_C, width=2)
        variable_box.next_to(step_box, DOWN, buff=0.32)

        step_group = VGroup(
            Text("Step 1", font_size=24, color=YELLOW_B),
            Text("Initialize linked list", font_size=24),
            Text("", font_size=18, color=GREY_A)
        )
        step_group.arrange(DOWN, aligned_edge=LEFT, buff=0.16)
        step_group.move_to(step_box.get_center())
        step_group.align_to(step_box, LEFT).shift(RIGHT * 0.25)

        variable_title = Text("State / Variables", font_size=22, color=TEAL_B)
        variable_title.next_to(variable_box.get_top(), DOWN, buff=0.15)

        variable_text = Text("Waiting for updates...", font_size=18)
        variable_text.move_to(variable_box.get_center()).shift(DOWN * 0.08)

        self.play(Create(step_box), FadeIn(step_group), run_time=0.9)
        self.play(Create(variable_box), FadeIn(variable_title), FadeIn(variable_text), run_time=0.9)

        for idx, step_data in enumerate(execution_steps):
            details = step_data.get("details", {}) if isinstance(step_data, dict) else {}
            step_number = step_data.get("step", idx + 1)
            action = step_data.get("action", "Process linked list")

            narration_text = ""
            if idx < len(NARRATION_STEPS):
                narration_text = self.safe_text(NARRATION_STEPS[idx], 72)

            new_step_group = VGroup(
                Text(f"Step {step_number}", font_size=24, color=YELLOW_B),
                Text(self.safe_text(action, 40), font_size=24),
                Text(self.build_detail_text(details), font_size=18, color=GREY_A)
            )
            new_step_group.arrange(DOWN, aligned_edge=LEFT, buff=0.16)
            new_step_group.move_to(step_box.get_center())
            new_step_group.align_to(step_box, LEFT).shift(RIGHT * 0.25)

            state_text = narration_text if narration_text else self.build_detail_text(details)
            new_variable_text = Text(state_text, font_size=18)
            new_variable_text.move_to(variable_box.get_center()).shift(DOWN * 0.08)

            step_values = self.get_step_values(details, base_values)
            new_list_visual = self.build_linked_list_state(step_values, details)
            new_list_visual.scale(0.78)
            new_list_visual.move_to(list_visual.get_center())

            self.play(
                ReplacementTransform(step_group, new_step_group),
                ReplacementTransform(variable_text, new_variable_text),
                ReplacementTransform(list_visual, new_list_visual),
                run_time=1.2
            )

            step_group = new_step_group
            variable_text = new_variable_text
            list_visual = new_list_visual
            self.wait(1.4 if narration_text else 1.0)

        final_result = "Visualization complete"
        last_details = execution_steps[-1].get("details", {}) if execution_steps else {}
        if isinstance(last_details, dict):
            if "result" in last_details:
                final_result = f"Result: {self.safe_text(last_details['result'], 28)}"
            elif "status" in last_details:
                final_result = f"Status: {self.safe_text(last_details['status'], 28)}"

        summary_box = RoundedRectangle(width=12.4, height=1.0, corner_radius=0.12)
        summary_box.set_fill(PURPLE_E, opacity=0.14)
        summary_box.set_stroke(PURPLE_C, width=2)
        summary_box.to_edge(DOWN).shift(UP * 0.15)

        summary = Text(final_result, font_size=24, color=PURPLE_B)
        summary.move_to(summary_box.get_center())

        self.play(Create(summary_box), FadeIn(summary), run_time=1.0)
        self.wait(2.0)
`;
}

module.exports = generateLinkedListScript;
