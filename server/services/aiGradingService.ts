export async function evaluateSubmission(rubric: string, content: string, isFormative: boolean = true) {
    // Simulate a 2-second delay
    await new Promise(res => setTimeout(res, 2000));

    if (isFormative) {
        return {
            score: null,
            ai_feedback: "Formative Check: Your argument is solid, but you should expand on the second point according to the rubric."
        };
    } else {
        return {
            score: 85,
            ai_feedback: "Final Grade: Strong effort. The logical flow is good."
        };
    }
}
