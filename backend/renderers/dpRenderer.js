function toPythonSafeJson(value) {
  return JSON.stringify(value || {}, null, 2)
    .replace(/\\/g, "\\\\")
    .replace(/'''/g, "\\'\\'\\'");
}

function generateDPScript(animation = {}, narrationSteps = []) {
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
                lines.append(f"{key}: {self.safe_text(value, 28)}")
        elif isinstance(example_input, list):
            lines.append("input: " + self.safe_text(example_input, 34))
        elif example_input not in (None, ""):
            lines.append("input: " + self.safe_text(example_input, 34))
        else:
            lines.append("Input not provided")
        return lines

    def get_dp_data(self, details, fallback_input):
        if isinstance(details, dict):
            if isinstance(details.get("dp"), list):
                return details["dp"]
            if isinstance(details.get("table"), list):
                return details["table"]

        if isinstance(fallback_input, dict):
            if isinstance(fallback_input.get("dp"), list):
                return fallback_input["dp"]
            if isinstance(fallback_input.get("table"), list):
                return fallback_input["table"]

        return []

    def is_matrix(self, value):
        return isinstance(value, list) and len(value) > 0 and all(isinstance(row, list) for row in value)

    def build_1d_dp_visual(self, arr, details):
        arr = arr[:10]
        cells = VGroup()
        index_labels = VGroup()

        active_indices = set()
        if isinstance(details, dict):
            for key in ["i", "j", "index", "idx", "current", "pos"]:
                if isinstance(details.get(key), int):
                    active_indices.add(details[key])

        source_indices = set()
        if isinstance(details, dict):
            for key in ["prev", "left", "right", "from1", "from2"]:
                if isinstance(details.get(key), int):
                    source_indices.add(details[key])

        for idx, value in enumerate(arr):
            box = RoundedRectangle(width=0.78, height=0.62, corner_radius=0.08)
            box.set_stroke(WHITE, width=2)
            box.set_fill(BLACK, opacity=0)

            if idx in source_indices:
                box.set_fill(BLUE_E, opacity=0.20)
                box.set_stroke(BLUE, width=3)

            if idx in active_indices:
                box.set_fill(YELLOW, opacity=0.28)
                box.set_stroke(YELLOW, width=4)

            txt = Text(self.safe_text(value, 8), font_size=22)
            txt.move_to(box.get_center())

            index = Text(str(idx), font_size=15, color=GREY_B)
            index.next_to(box, DOWN, buff=0.08)

            cells.add(VGroup(box, txt))
            index_labels.add(index)

        cells.arrange(RIGHT, buff=0.10)
        index_labels.arrange(RIGHT, buff=0.38)
        index_labels.next_to(cells, DOWN, buff=0.10)

        title = Text("DP Array", font_size=24, color=BLUE_B)
        title.next_to(cells, UP, buff=0.16)

        return VGroup(title, cells, index_labels)

    def build_2d_dp_visual(self, matrix, details):
        matrix = matrix[:5]
        matrix = [row[:6] if isinstance(row, list) else [row] for row in matrix]

        rows = len(matrix)
        cols = max((len(row) for row in matrix), default=0)

        grid = VGroup()

        active = None
        source_a = None
        source_b = None

        if isinstance(details, dict):
            if isinstance(details.get("row"), int) and isinstance(details.get("col"), int):
                active = (details["row"], details["col"])
            elif isinstance(details.get("i"), int) and isinstance(details.get("j"), int):
                active = (details["i"], details["j"])

            if isinstance(details.get("fromA"), list) and len(details["fromA"]) == 2:
                source_a = tuple(details["fromA"])
            if isinstance(details.get("fromB"), list) and len(details["fromB"]) == 2:
                source_b = tuple(details["fromB"])

        row_groups = []
        for r in range(rows):
            row_group = VGroup()
            for c in range(cols):
                value = matrix[r][c] if c < len(matrix[r]) else ""

                box = RoundedRectangle(width=0.72, height=0.56, corner_radius=0.08)
                box.set_stroke(WHITE, width=1.8)
                box.set_fill(BLACK, opacity=0)

                if source_a == (r, c) or source_b == (r, c):
                    box.set_fill(BLUE_E, opacity=0.20)
                    box.set_stroke(BLUE, width=3)

                if active == (r, c):
                    box.set_fill(YELLOW, opacity=0.28)
                    box.set_stroke(YELLOW, width=4)

                txt = Text(self.safe_text(value, 6), font_size=20)
                txt.move_to(box.get_center())

                row_group.add(VGroup(box, txt))

            row_group.arrange(RIGHT, buff=0.08)
            row_groups.append(row_group)
            grid.add(row_group)

        grid.arrange(DOWN, buff=0.08)

        title = Text("DP Table", font_size=24, color=BLUE_B)
        title.next_to(grid, UP, buff=0.16)

        return VGroup(title, grid)

    def build_result_visual(self, details):
        result = None
        if isinstance(details, dict):
            if "result" in details:
                result = details["result"]
            elif "answer" in details:
                result = details["answer"]

        box = RoundedRectangle(width=4.9, height=0.82, corner_radius=0.12)
        box.set_stroke(PURPLE_C, width=2)
        box.set_fill(PURPLE_E, opacity=0.12)

        text = Text(
            "Result: " + self.safe_text(result if result is not None else "pending", 26),
            font_size=20,
            color=PURPLE_B
        )
        text.move_to(box.get_center())

        return VGroup(box, text)

    def build_detail_text(self, details):
        if not isinstance(details, dict):
            return "No details"

        parts = []
        for key in ["i", "j", "index", "idx", "row", "col", "current", "value", "result", "status"]:
            if key in details:
                parts.append(f"{key}: {self.safe_text(details[key], 14)}")

        if "formula" in details:
            parts.append(f"formula: {self.safe_text(details['formula'], 24)}")

        if "choice" in details:
            parts.append(f"choice: {self.safe_text(details['choice'], 18)}")

        return " | ".join(parts[:6]) if parts else "Processing DP step"

    def construct(self):
        animation = ANIMATION or {}
        example_input = animation.get("exampleInput", {})
        execution_steps = animation.get("executionSteps", []) or []

        if not execution_steps:
            execution_steps = [{
                "step": 1,
                "action": "Initialize DP",
                "details": {"status": "No steps provided"}
            }]

        title = Text("Dynamic Programming Visualization", font_size=32, weight=BOLD)
        title.to_edge(UP)
        self.play(FadeIn(title, shift=DOWN), run_time=1.0)

        left_panel = RoundedRectangle(width=7.2, height=5.8, corner_radius=0.16)
        left_panel.set_fill(BLUE_E, opacity=0.08)
        left_panel.set_stroke(BLUE_C, width=2)
        left_panel.to_corner(UL).shift(DOWN * 0.7 + RIGHT * 0.35)

        right_panel = RoundedRectangle(width=6.0, height=5.8, corner_radius=0.16)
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
        first_dp = self.get_dp_data(first_details, example_input)

        if self.is_matrix(first_dp):
            dp_visual = self.build_2d_dp_visual(first_dp, first_details)
            dp_visual.scale(0.82)
        else:
            dp_visual = self.build_1d_dp_visual(first_dp if isinstance(first_dp, list) else [], first_details)
            dp_visual.scale(0.86)

        dp_visual.move_to(left_panel.get_center()).shift(DOWN * 1.0)
        self.play(FadeIn(dp_visual), run_time=1.0)

        step_box = RoundedRectangle(width=5.25, height=2.05, corner_radius=0.14)
        step_box.set_fill(GREEN_E, opacity=0.10)
        step_box.set_stroke(GREEN_C, width=2)
        step_box.next_to(step_title, DOWN, buff=0.30)

        variable_box = RoundedRectangle(width=5.25, height=1.35, corner_radius=0.14)
        variable_box.set_fill(TEAL_E, opacity=0.10)
        variable_box.set_stroke(TEAL_C, width=2)
        variable_box.next_to(step_box, DOWN, buff=0.28)

        result_box = RoundedRectangle(width=5.25, height=1.05, corner_radius=0.14)
        result_box.set_fill(PURPLE_E, opacity=0.10)
        result_box.set_stroke(PURPLE_C, width=2)
        result_box.next_to(variable_box, DOWN, buff=0.26)

        step_group = VGroup(
            Text("Step 1", font_size=22, color=YELLOW_B),
            Text("Initialize DP", font_size=22),
            Text("", font_size=16, color=GREY_A)
        )
        step_group.arrange(DOWN, aligned_edge=LEFT, buff=0.14)
        step_group.move_to(step_box.get_center())
        step_group.align_to(step_box, LEFT).shift(RIGHT * 0.22)

        variable_title = Text("State / Variables", font_size=20, color=TEAL_B)
        variable_title.next_to(variable_box.get_top(), DOWN, buff=0.14)

        variable_text = Text("Waiting for updates...", font_size=17)
        variable_text.move_to(variable_box.get_center()).shift(DOWN * 0.06)

        result_title = Text("Current Result", font_size=20, color=PURPLE_B)
        result_title.next_to(result_box.get_top(), DOWN, buff=0.12)

        result_visual = self.build_result_visual(first_details).scale(0.82)
        result_visual.move_to(result_box.get_center()).shift(DOWN * 0.02)

        self.play(Create(step_box), FadeIn(step_group), run_time=0.9)
        self.play(Create(variable_box), FadeIn(variable_title), FadeIn(variable_text), run_time=0.9)
        self.play(Create(result_box), FadeIn(result_title), FadeIn(result_visual), run_time=0.9)

        current_result_visual = result_visual

        for idx, step_data in enumerate(execution_steps):
            details = step_data.get("details", {}) if isinstance(step_data, dict) else {}
            step_number = step_data.get("step", idx + 1)
            action = step_data.get("action", "Process DP")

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

            step_dp = self.get_dp_data(details, example_input)
            if self.is_matrix(step_dp):
                new_dp_visual = self.build_2d_dp_visual(step_dp, details)
                new_dp_visual.scale(0.82)
            else:
                new_dp_visual = self.build_1d_dp_visual(step_dp if isinstance(step_dp, list) else [], details)
                new_dp_visual.scale(0.86)

            new_dp_visual.move_to(dp_visual.get_center())

            new_result_visual = self.build_result_visual(details).scale(0.82)
            new_result_visual.move_to(result_box.get_center()).shift(DOWN * 0.02)

            self.play(
                ReplacementTransform(step_group, new_step_group),
                ReplacementTransform(variable_text, new_variable_text),
                ReplacementTransform(dp_visual, new_dp_visual),
                ReplacementTransform(current_result_visual, new_result_visual),
                run_time=1.2
            )

            step_group = new_step_group
            variable_text = new_variable_text
            dp_visual = new_dp_visual
            current_result_visual = new_result_visual
            self.wait(1.45 if narration_text else 1.0)

        final_result = "Visualization complete"
        last_details = execution_steps[-1].get("details", {}) if execution_steps else {}
        if isinstance(last_details, dict):
            if "result" in last_details:
                final_result = f"Result: {self.safe_text(last_details['result'], 28)}"
            elif "status" in last_details:
                final_result = f"Status: {self.safe_text(last_details['status'], 28)}"

        summary_box = RoundedRectangle(width=13.1, height=0.95, corner_radius=0.12)
        summary_box.set_fill(PURPLE_E, opacity=0.14)
        summary_box.set_stroke(PURPLE_C, width=2)
        summary_box.to_edge(DOWN).shift(UP * 0.15)

        summary = Text(final_result, font_size=24, color=PURPLE_B)
        summary.move_to(summary_box.get_center())

        self.play(Create(summary_box), FadeIn(summary), run_time=1.0)
        self.wait(2.2)
`;
}

module.exports = generateDPScript;
