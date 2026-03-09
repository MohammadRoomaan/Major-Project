function toPythonSafeJson(value) {
  return JSON.stringify(value || {}, null, 2)
    .replace(/\\/g, "\\\\")
    .replace(/'''/g, "\\'\\'\\'");
}

function generateStackScript(animation = {}, narrationSteps = []) {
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
                lines.append(f"{key}: {self.safe_text(value, 24)}")
        elif isinstance(example_input, list):
            lines.append("input: " + self.safe_text(example_input, 28))
        elif isinstance(example_input, str):
            lines.append("input: " + self.safe_text(example_input, 28))
        else:
            lines.append("Input not provided")
        return lines

    def extract_input_stream(self, example_input):
        if isinstance(example_input, str):
            return list(example_input)
        if isinstance(example_input, list):
            return [str(x) for x in example_input[:10]]
        if isinstance(example_input, dict):
            for key in ["input", "chars", "string", "s", "sequence", "tokens"]:
                if key in example_input:
                    value = example_input[key]
                    if isinstance(value, str):
                        return list(value)
                    if isinstance(value, list):
                        return [str(x) for x in value[:10]]
        return []

    def draw_stack_state(self, stack_values):
        container = RoundedRectangle(width=2.0, height=3.8, corner_radius=0.12)
        container.set_stroke(BLUE_C, width=3)
        container.set_fill(BLUE_E, opacity=0.08)

        slots = VGroup()
        labels = VGroup()

        max_visible = 5
        shown = stack_values[-max_visible:]
        shown = list(shown)

        # Bottom to top slots
        start_y = -1.15
        gap = 0.62

        for i in range(max_visible):
            slot = Rectangle(width=1.35, height=0.52)
            slot.set_stroke(GREY_B, width=1.3)
            slot.set_fill(BLACK, opacity=0)
            y = start_y + i * gap
            slot.move_to(container.get_center() + UP * y)
            slots.add(slot)

        for idx, value in enumerate(shown):
            label = Text(self.safe_text(value, 8), font_size=24, color=YELLOW)
            slot_index = idx + (max_visible - len(shown))
            label.move_to(slots[slot_index].get_center())
            labels.add(label)

        title = Text("Stack", font_size=24, color=BLUE_B)
        title.next_to(container, UP, buff=0.16)

        top_label = Text("TOP", font_size=18, color=GREEN_B)
        if len(shown) > 0:
            top_slot_index = max_visible - 1
            top_label.next_to(slots[top_slot_index], RIGHT, buff=0.18)
        else:
            top_label.next_to(container.get_top(), RIGHT, buff=0.18)

        return VGroup(container, slots, labels, title, top_label)

    def build_pointer_text(self, details):
        if not isinstance(details, dict):
            return "No details"

        parts = []
        for key in ["currentChar", "char", "token", "action", "result", "index", "top"]:
            if key in details:
                parts.append(f"{key}: {self.safe_text(details[key], 16)}")

        if "stack" in details:
            parts.append(f"stack size: {len(details['stack']) if isinstance(details['stack'], list) else '?'}")

        return " | ".join(parts) if parts else "Processing step"

    def get_stack_values(self, details):
        if isinstance(details, dict) and isinstance(details.get("stack"), list):
            return [str(x) for x in details["stack"]]
        return []

    def construct(self):
        animation = ANIMATION or {}
        example_input = animation.get("exampleInput", {})
        execution_steps = animation.get("executionSteps", []) or []

        if not execution_steps:
            execution_steps = [{
                "step": 1,
                "action": "Initialize stack",
                "details": {"stack": []}
            }]

        title = Text("Stack Visualization", font_size=34, weight=BOLD)
        title.to_edge(UP)
        self.play(FadeIn(title, shift=DOWN), run_time=1.0)

        left_panel = RoundedRectangle(width=6.2, height=5.6, corner_radius=0.16)
        left_panel.set_fill(BLUE_E, opacity=0.08)
        left_panel.set_stroke(BLUE_C, width=2)
        left_panel.to_corner(UL).shift(DOWN * 0.7 + RIGHT * 0.35)

        right_panel = RoundedRectangle(width=7.0, height=5.4, corner_radius=0.16)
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

        input_stream = self.extract_input_stream(example_input)
        stream_group = VGroup()
        chars = VGroup()

        if input_stream:
            for ch in input_stream[:10]:
                box = RoundedRectangle(width=0.52, height=0.52, corner_radius=0.08)
                box.set_stroke(WHITE, width=1.4)
                box.set_fill(BLACK, opacity=0)
                txt = Text(self.safe_text(ch, 3), font_size=20)
                txt.move_to(box.get_center())
                chars.add(VGroup(box, txt))

            chars.arrange(RIGHT, buff=0.07)

            stream_label = Text("Current stream", font_size=18, color=GREY_B)
            stream_label.next_to(chars, UP, buff=0.10)

            stream_group = VGroup(stream_label, chars)
            stream_group.next_to(input_text, DOWN, buff=0.22)
            stream_group.align_to(left_panel, LEFT).shift(RIGHT * 0.18)

            self.play(FadeIn(stream_group, shift=UP * 0.15), run_time=0.8)

        current_stack_values = self.get_stack_values(execution_steps[0].get("details", {}))
        stack_visual = self.draw_stack_state(current_stack_values)
        stack_visual.scale(0.88)
        stack_visual.move_to(left_panel.get_center()).shift(DOWN * 1.25 + RIGHT * 1.1)
        self.play(FadeIn(stack_visual), run_time=1.0)

        step_box = RoundedRectangle(width=6.1, height=2.0, corner_radius=0.14)
        step_box.set_fill(GREEN_E, opacity=0.10)
        step_box.set_stroke(GREEN_C, width=2)
        step_box.next_to(step_title, DOWN, buff=0.34)

        variable_box = RoundedRectangle(width=6.1, height=1.4, corner_radius=0.14)
        variable_box.set_fill(TEAL_E, opacity=0.10)
        variable_box.set_stroke(TEAL_C, width=2)
        variable_box.next_to(step_box, DOWN, buff=0.32)

        step_group = VGroup(
            Text("Step 1", font_size=24, color=YELLOW_B),
            Text("Initialize stack", font_size=24),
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

        max_steps = max(len(execution_steps), len(NARRATION_STEPS))
        steps_to_render = execution_steps[:max_steps]

        for idx, step_data in enumerate(steps_to_render):
            details = step_data.get("details", {}) if isinstance(step_data, dict) else {}
            step_number = step_data.get("step", idx + 1)
            action = step_data.get("action", "Process stack")

            narration_text = ""
            if idx < len(NARRATION_STEPS):
                narration_text = self.safe_text(NARRATION_STEPS[idx], 72)

            new_step_group = VGroup(
                Text(f"Step {step_number}", font_size=24, color=YELLOW_B),
                Text(self.safe_text(action, 40), font_size=24),
                Text(self.build_pointer_text(details), font_size=18, color=GREY_A)
            )
            new_step_group.arrange(DOWN, aligned_edge=LEFT, buff=0.16)
            new_step_group.move_to(step_box.get_center())
            new_step_group.align_to(step_box, LEFT).shift(RIGHT * 0.25)

            state_text = narration_text if narration_text else self.build_pointer_text(details)
            new_variable_text = Text(state_text, font_size=18)
            new_variable_text.move_to(variable_box.get_center()).shift(DOWN * 0.08)

            new_stack_values = self.get_stack_values(details)
            new_stack_visual = self.draw_stack_state(new_stack_values)
            new_stack_visual.move_to(stack_visual.get_center())

            animations = [
                ReplacementTransform(step_group, new_step_group),
                ReplacementTransform(variable_text, new_variable_text),
                ReplacementTransform(stack_visual, new_stack_visual),
            ]

            if len(stream_group) > 0:
                chars_group = stream_group[1]

                # reset stream boxes first
                for item in chars_group:
                    animations.append(item[0].animate.set_stroke(WHITE, width=1.4).set_fill(BLACK, opacity=0))

                current_index = details.get("index", None)

                if isinstance(current_index, int) and 0 <= current_index < len(chars_group):
                    animations.append(
                        chars_group[current_index][0].animate.set_stroke(YELLOW, width=3).set_fill(YELLOW, opacity=0.18)
                    )

            self.play(*animations, run_time=1.2)
            step_group = new_step_group
            variable_text = new_variable_text
            stack_visual = new_stack_visual
            self.wait(1.4 if narration_text else 1.0)

        final_result = "Visualization complete"
        last_details = execution_steps[-1].get("details", {})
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

module.exports = generateStackScript;
